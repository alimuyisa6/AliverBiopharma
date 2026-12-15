 import { supabase } from './core.js';
import {
  parseAndValidateBody,
  requireAuth,
  requireAdmin,
  isFullyAuthorizedAdmin,
  SecurityError,
} from './security-middleware.js';
import { createNotification } from './notifications.js';

async function getUserEmail(userId) {
  try {
    const { data: { user } } = await supabase.auth.admin.getUserById(userId);
    return user?.email || 'Unknown';
  } catch {
    return 'Unknown';
  }
}

export async function handler(req, res, path, ctx) {
  if (req.method === 'GET') {
    return handleGet(path, req, res, ctx);
  }
  if (req.method === 'POST') {
    const body = await parseAndValidateBody(req);
    return handlePost(path, body, req, res, ctx);
  }
  throw new SecurityError('Method not allowed', 405);
}

async function handleGet(path, req, res, ctx) {
  switch (path) {
    case 'get_chat_messages':             requireAuth(ctx); return getChatMessages(req, res, ctx);
    case 'check_admin_online':            return checkAdminOnline(req, res);
    case 'admin_get_pending_requests':    requireAdmin(ctx); return adminGetPendingRequests(req, res, ctx);
    case 'admin_get_active_chats':        requireAdmin(ctx); return adminGetActiveChats(req, res, ctx);
    default: throw new SecurityError('Invalid action', 400);
  }
}

async function handlePost(path, body, req, res, ctx) {
  switch (path) {
    case 'request_chat':          requireAuth(ctx); return requestChat(body, res, ctx);
    case 'send_chat_message':     requireAuth(ctx); return sendChatMessage(body, res, ctx);
    case 'delete_chat_message':   requireAuth(ctx); return deleteChatMessage(body, res, ctx);
    case 'update_user_presence':  requireAuth(ctx); return updateUserPresence(req, res, ctx);
    case 'admin_accept_chat':     requireAdmin(ctx); return adminAcceptChat(body, res, ctx);
    case 'admin_reject_chat':     requireAdmin(ctx); return adminRejectChat(body, res, ctx);
    case 'admin_update_presence': requireAdmin(ctx); return adminUpdatePresence(body, res, ctx);
    default: throw new SecurityError('Invalid action', 400);
  }
}

async function requestChat(body, res, ctx) {
  const { data: existing } = await supabase
    .from('chat_rooms')
    .select('id, status')
    .eq('user_id', ctx.userId)
    .in('status', ['requested', 'active'])
    .maybeSingle();

  if (existing) {
    return res.status(200).json({ room_id: existing.id, status: existing.status });
  }

  const { data, error } = await supabase
    .from('chat_rooms')
    .insert({
      user_id: ctx.userId,
      status: 'requested',
      requested_at: new Date().toISOString(),
      created_at: new Date().toISOString(),
    })
    .select()
    .single();

  if (error?.code === '23505') {
    const { data: activeRoom, error: lookupError } = await supabase
      .from('chat_rooms')
      .select('id, status')
      .eq('user_id', ctx.userId)
      .in('status', ['requested', 'active'])
      .maybeSingle();
    if (!lookupError && activeRoom) return res.status(200).json({ room_id: activeRoom.id, status: activeRoom.status });
  }
  if (error) throw new SecurityError('Failed to request chat', 500);
  return res.status(200).json({ room_id: data.id, status: data.status });
}

async function getChatMessages(req, res, ctx) {
  const { room_id } = req.query;
  if (!room_id) throw new SecurityError('room_id required', 400);

  const { data: room } = await supabase
    .from('chat_rooms')
    .select('user_id, assigned_admin')
    .eq('id', room_id)
    .maybeSingle();

  if (!room) throw new SecurityError('Room not found', 404);
  const adminAccess = isFullyAuthorizedAdmin(ctx);
  if (room.user_id !== ctx.userId && !adminAccess) throw new SecurityError('Access denied', 403);
  if (adminAccess && room.assigned_admin && ![ctx.userId, ctx.adminData?.id, ctx.adminData?.admin_id].includes(room.assigned_admin)) {
    throw new SecurityError('This chat is assigned to another administrator', 403);
  }

  const { data, error } = await supabase
    .from('chat_messages')
    .select('id, sender_type, content, created_at, deleted_by_user')
    .eq('room_id', room_id)
    .eq('deleted_by_user', false)
    .order('created_at', { ascending: true });

  if (error) throw new SecurityError('Failed to fetch messages', 500);
  return res.status(200).json(data || []);
}

async function sendChatMessage(body, res, ctx) {
  const { room_id, message } = body;
  if (typeof room_id !== 'string' || typeof message !== 'string' || !message.trim() || message.trim().length > 4000) {
    throw new SecurityError('A valid room_id and message of at most 4000 characters are required', 400);
  }

  const senderIsAdmin = isFullyAuthorizedAdmin(ctx);
  const { data: room, error: roomError } = await supabase
    .from('chat_rooms')
    .select('user_id')
    .eq('id', room_id)
    .maybeSingle();

  if (roomError) throw new SecurityError('Unable to load chat room', 500);
  if (!room) throw new SecurityError('Room not found', 404);

  const { data, error } = await supabase.rpc('send_support_chat_message_atomically', {
    p_room_id: room_id,
    p_user_id: ctx.userId,
    p_sender_type: senderIsAdmin ? 'admin' : 'user',
    p_admin_id: senderIsAdmin ? ctx.adminData?.id || ctx.adminData?.admin_id || null : null,
    p_content: message.trim()
  });

  if (error) {
    if (error.code === '55000') throw new SecurityError('This chat is not active', 409);
    if (error.code === '42501') throw new SecurityError('Access denied', 403);
    if (error.code === 'P0002') throw new SecurityError('Room not found', 404);
    throw new SecurityError('Failed to send message', 500);
  }

  if (senderIsAdmin) await createNotification(room.user_id, 'chat_message_received', {});
  return res.status(200).json({ success: true, message: data });
}

async function deleteChatMessage(body, res, ctx) {
  const { message_id } = body;
  if (typeof message_id !== 'string' || !message_id) throw new SecurityError('message_id required', 400);

  const { data, error } = await supabase.rpc('delete_support_chat_message_atomically', {
    p_message_id: message_id,
    p_user_id: ctx.userId
  });

  if (error) {
    if (error.code === 'P0002') throw new SecurityError('Message not found', 404);
    if (error.code === '42501') throw new SecurityError('Access denied', 403);
    throw new SecurityError('Failed to delete message', 500);
  }

  return res.status(200).json({ success: Boolean(data) });
}

async function updateUserPresence(req, res, ctx) {
  const { error } = await supabase
    .from('user_presence')
    .upsert(
      { user_id: ctx.userId, last_seen: new Date().toISOString() },
      { onConflict: 'user_id' }
    );
  if (error) throw new SecurityError('Unable to update presence', 500);
  return res.status(200).json({ success: true });
}

async function checkAdminOnline(req, res) {
  const { data } = await supabase
    .from('admin_master')
    .select('is_online, is_busy')
    .eq('is_active', true)
    .eq('is_online', true)
    .eq('is_busy', false)
    .limit(1);

  return res.status(200).json({ online: data && data.length > 0 });
}

async function adminGetPendingRequests(req, res, ctx) {
  const { data, error } = await supabase
    .from('chat_rooms')
    .select('id, user_id, status, requested_at')
    .eq('status', 'requested')
    .order('requested_at', { ascending: true });

  if (error) throw new SecurityError('Failed to fetch pending requests', 500);

  const rooms = await Promise.all(
    (data || []).map(async (room) => {
      const email = await getUserEmail(room.user_id);
      return { ...room, user_email: email };
    })
  );

  return res.status(200).json(rooms);
}

async function adminAcceptChat(body, res, ctx) {
  const { room_id } = body;
  if (!room_id) throw new SecurityError('room_id required', 400);

  const { data: room, error } = await supabase
    .from('chat_rooms')
    .update({
      status: 'active',
      assigned_admin: ctx.adminData.id,
    })
    .eq('id', room_id)
    .eq('status', 'requested')
    .is('assigned_admin', null)
    .select('user_id')
    .single();

  if (error || !room) throw new SecurityError('Chat request is no longer available to accept', 409);

  await createNotification(room.user_id, 'chat_request_accepted', {});
  return res.status(200).json({ success: true });
}

async function adminRejectChat(body, res, ctx) {
  const { room_id } = body;
  if (!room_id) throw new SecurityError('room_id required', 400);

  const { data, error } = await supabase
    .from('chat_rooms')
    .update({ status: 'closed', closed_at: new Date().toISOString(), closed_by: ctx.userId })
    .eq('id', room_id)
    .eq('status', 'requested')
    .select('id')
    .maybeSingle();

  if (error || !data) throw new SecurityError('Chat request is no longer available to reject', 409);
  return res.status(200).json({ success: true });
}

async function adminGetActiveChats(req, res, ctx) {
  const { data, error } = await supabase
    .from('chat_rooms')
    .select('id, user_id, assigned_admin, status, created_at, requested_at')
    .eq('status', 'active')
    .order('created_at', { ascending: false });

  if (error) throw new SecurityError('Failed to fetch active chats', 500);

  const adminIds = [ctx.userId, ctx.adminData?.id, ctx.adminData?.admin_id].filter(Boolean);
  const visibleRooms = (data || []).filter((room) => !room.assigned_admin || adminIds.includes(room.assigned_admin));
  const rooms = await Promise.all(
    visibleRooms.map(async (room) => {
      const email = await getUserEmail(room.user_id);
      return { ...room, user_email: email };
    })
  );

  return res.status(200).json(rooms);
}

async function adminUpdatePresence(body, res, ctx) {
  const { is_online, is_busy } = body;
  if (typeof is_online !== 'boolean' || typeof is_busy !== 'boolean') {
    throw new SecurityError('Presence values must be booleans', 400);
  }
  const { error } = await supabase
    .from('admin_master')
    .update({
      is_online,
      is_busy,
      updated_at: new Date().toISOString(),
    })
    .eq('id', ctx.adminData.id);

  if (error) throw new SecurityError('Failed to update presence', 500);
  return res.status(200).json({ success: true });
}
