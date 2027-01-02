// src/api/client.js

let csrfToken = null;

const API_BASE = '/api/server';
const pendingRequests = new Map();
const requestQueue = [];
const MAX_CONCURRENT = 6;
const REQUEST_TIMEOUT_MS = 30000;

let activeRequests = 0;
let processingQueue = false;

function handleRestrictionResponse(errorData) {
pendingRequests.clear();
requestQueue.length = 0;

try {
localStorage.setItem(
'login_message',
errorData?.error || 'Account restricted'
);
localStorage.removeItem('user');
} catch {}

try {
sessionStorage.clear();
} catch {}

csrfToken = null;

if (typeof window !== 'undefined') {
window.location.replace('/login');
}

throw new Error('Account restricted');
}

async function processQueue() {
if (processingQueue) return;

processingQueue = true;

try {
while (requestQueue.length > 0 && activeRequests < MAX_CONCURRENT) {
requestQueue.sort((a, b) => b.priority - a.priority);
const item = requestQueue.shift();

if (!item) break;  

  const { key, execute, resolve, reject } = item;  

  activeRequests += 1;  

  Promise.resolve()  
    .then(execute)  
    .then(resolve)  
    .catch(reject)  
    .finally(() => {  
      activeRequests -= 1;  
      pendingRequests.delete(key);  
      processQueue();  
    });  
}

} finally {
processingQueue = false;
}
}

function stableSerialize(value) {
if (value === undefined) return 'undefined';
if (value === null) return 'null';

if (typeof FormData !== 'undefined' && value instanceof FormData) {
return 'formdata';
}

if (Array.isArray(value)) {
return `[${value.map(stableSerialize).join(',')}]`;
}

if (typeof value === 'object') {
return `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${stableSerialize(value[key])}`).join(',')}}`;
}

return JSON.stringify(value);
}

function canonicalKey(method, moduleName, path, body, isFormData) {
const normalizedMethod = String(method || 'GET').toUpperCase();

const bodyKey =
isFormData
? 'formdata'
: normalizedMethod === 'GET' || normalizedMethod === 'HEAD'
? 'empty'
: stableSerialize(body || {});

return `${normalizedMethod}:${moduleName}:${path}:${bodyKey}`;
}

function dedupeAndQueue(key, execute, priority = 0) {
if (pendingRequests.has(key)) {
const queued = requestQueue.find((item) => item.key === key);
if (queued && priority > queued.priority) queued.priority = priority;
return pendingRequests.get(key);
}

const promise = new Promise((resolve, reject) => {
requestQueue.push({
key,
execute,
resolve,
reject,
priority
});

processQueue();

});

pendingRequests.set(key, promise);

return promise;
}

async function parseResponse(res) {
const text = await res.text();

if (!text) return {};

try {
return JSON.parse(text);
} catch {
return {
error: 'Unexpected server response. Please try again.'
};
}
}

function getErrorMessage(json, status) {
if (json?.error) return json.error;
if (json?.message) return json.message;

if (status === 400) return 'Invalid request.';
if (status === 401) return 'Authentication required.';
if (status === 403) return 'Access denied.';
if (status === 404) return 'Resource not found.';
if (status === 409) return 'Request conflicts with the current state.';
if (status === 429) return 'Too many requests. Please try again shortly.';
if (status >= 500) return 'Server error. Please try again later.';

return 'Request failed.';
}

function extractData(json) {
return json?.data !== undefined ? json.data : json;
}

async function executeRequest(url, options) {
const nextOptions = { ...(options || {}) };
nextOptions.headers = { ...(options?.headers || {}) };
if (typeof window !== 'undefined') {
  nextOptions.headers['X-App-Route'] = window.location.pathname || '/';
}

const controller = new AbortController();
const timeoutId = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
nextOptions.signal = controller.signal;

let res;
try {
  res = await fetch(url, nextOptions);
} catch (error) {
  if (error?.name === 'AbortError') {
    const timeoutError = new Error('The request timed out. Please try again.');
    timeoutError.code = 'REQUEST_TIMEOUT';
    throw timeoutError;
  }
  throw error;
} finally {
  clearTimeout(timeoutId);
}
const json = await parseResponse(res);

if (json?.csrf_token) {
csrfToken = json.csrf_token;
}

if (!res.ok) {
if (res.status === 403 && json?.restricted) {
handleRestrictionResponse(json);
}

const error = new Error(getErrorMessage(json, res.status));  
error.status = res.status;  
error.data = json;  
throw error;

}

return extractData(json);
}

export async function apiCall(
moduleName,
path,
body = {},
method = 'POST',
isFormData = false
) {
const normalizedMethod = String(method || 'POST').toUpperCase();

const url =
`${API_BASE}?module=${encodeURIComponent(moduleName)}` +
`&path=${encodeURIComponent(path)}`;

const cacheKey = canonicalKey(
normalizedMethod,
moduleName,
path,
body,
isFormData
);

return dedupeAndQueue(cacheKey, async () => {
const headers = {};

if (csrfToken) {  
  headers['X-CSRF-Token'] = csrfToken;  
}  

let fetchBody;  

if (isFormData) {  
  fetchBody = body;  
} else if (  
  normalizedMethod !== 'GET' &&  
  normalizedMethod !== 'HEAD'  
) {  
  headers['Content-Type'] = 'application/json';  
  fetchBody = JSON.stringify(body ?? {});  
}  

return executeRequest(url, {  
  method: normalizedMethod,  
  headers,  
  credentials: 'include',  
  body: fetchBody  
});

});
}

export async function deleteRequest(
moduleName,
path,
params = {}
) {
return apiCall(moduleName, path, params, 'DELETE');
}

export async function getRequest(
moduleName,
path,
params = {},
options = {}
) {
const queryParams = new URLSearchParams();

if (params && typeof params === 'object') {
Object.entries(params).forEach(([key, value]) => {
if (value === undefined || value === null) return;

if (Array.isArray(value)) {  
    value.forEach((item) => {  
      if (item !== undefined && item !== null) {  
        queryParams.append(key, String(item));  
      }  
    });  
    return;  
  }  

  queryParams.append(key, String(value));  
});

}

const query = queryParams.toString();

const url =
`${API_BASE}?module=${encodeURIComponent(moduleName)}` +
`&path=${encodeURIComponent(path)}` +
`${query ? `&${query}` : ''}`;

// Some authenticated lists depend on the user's active curriculum scope,
 // which is resolved server-side and is not part of the URL query. Include the
 // scope in the in-flight request key so a class switch cannot reuse a prior
 // class's still-pending response. This key is client-side only.
const requestScope = options?.requestScope == null ? '' : String(options.requestScope);
const priority = options?.priority === 'background' ? -1 : 0;
const cacheKey = `GET:${moduleName}:${path}:${query}:scope=${requestScope}`;

return dedupeAndQueue(cacheKey, async () => {
return executeRequest(url, {
method: 'GET',
credentials: 'include'
});
}, priority);
}

export async function signin(
email,
password,
turnstile_token,
mfa_code,
device_approval_code
) {
return apiCall('auth', 'signin', {
email,
password,
turnstile_token,
mfa_code,
device_approval_code
});
}

export async function getPasskeyConfig() {
return getRequest('auth', 'passkey_config');
}

export async function signinWithPasskey(access_token, mfa_code = null, device_approval_code = null) {
return apiCall('auth', 'passkey_signin', {
access_token,
mfa_code,
device_approval_code
});
}

export async function signout() {
return apiCall('auth', 'signout', {});
}

export async function getPasswordStrength(password) {
return apiCall('auth', 'password_strength', { password });
}

export async function signup(
email,
password,
turnstile_token,
extra = {}
) {
return apiCall('auth', 'signup', {
email,
password,
turnstile_token,
...extra
});
}

export async function getUser() {
const url = `${API_BASE}?module=auth&path=get_user`;

return dedupeAndQueue('GET:auth:get_user:fresh', async () =>
  executeRequest(url, {
    method: 'GET',
    credentials: 'include',
    cache: 'no-store'
  })
);
}

export async function updateProfile(full_name) {
return apiCall('auth', 'update_profile', {
full_name
});
}

export async function changePassword(
current_password,
new_password
) {
return apiCall('auth', 'change_password', {
current_password,
new_password
});
}

export async function requestHandoff() {
return apiCall('auth', 'handoff_create', {});
}

export async function exchangeHandoff(token) {
return apiCall('auth', 'handoff_exchange', {
token
});
}

export async function bootstrapPlatform(level) {
return getRequest('platform', 'bootstrap', {
level
});
}

export async function getPlatformConfig(level) {
return getRequest('platform', 'config', {
level
});
}

export async function getHeader(level) {
return getRequest('platform', 'header', {
level
});
}

export async function getFooter(level) {
return getRequest('platform', 'footer', {
level
});
}

export async function getLandingPage(level) {
return getRequest('platform', 'landing', {
level
});
}

export async function getOnboardingConfig(level) {
return getRequest('platform', 'onboarding_config', {
level
});
}

export async function getUIComponents(level) {
return getRequest('platform', 'ui_components', {
level
});
}

export async function getPlatformSections(levelId) {
return getRequest('platform', 'sections', {
level_id: levelId
});
}

export async function getAllSiteSections() {
  const { getCached, setCache } = await import('../utils/cache');
  const cacheKey = 'site_sections';
  const cached = getCached(cacheKey);

  if (cached) {
    getRequest('site-sections', 'get_all_site_sections')
      .then((data) => setCache(cacheKey, data))
      .catch(() => {});
    return cached;
  }

  const data = await getRequest('site-sections', 'get_all_site_sections');
  setCache(cacheKey, data);
  return data;
}

export async function getSectionHeadings() {
return getRequest(
'site-sections',
'get_section_headings'
);
}

export async function updateSiteSection(section, data) {
return apiCall(
'site-sections',
'update_site_section',
{
section,
data
}
);
}

export async function updateSectionHeadings(headings) {
return apiCall(
'site-sections',
'update_section_headings',
{
headings
}
);
}

export async function getInfoSection(section) {
  return getRequest('site-sections', 'get_info_section', { section });
}

export async function getInfoSectionHtml(section) {
  const { getCached, setCache } = await import('../utils/cache');
  const cacheKey = `server_html_info_v3_${section}`;
  const cached = getCached(cacheKey);

  if (cached?.html) {
    getRequest('site-sections', 'get_info_section_html', { section })
      .then((data) => setCache(cacheKey, data))
      .catch(() => {});
    return cached;
  }

  const data = await getRequest('site-sections', 'get_info_section_html', { section });
  if (!data?.html) throw new Error('Page content is unavailable.');
  setCache(cacheKey, data);
  return data;
}

export async function getInfoSectionsList() {
return getRequest(
'site-sections',
'get_info_sections_list'
);
}

export async function updateInfoSection(section, data) {
return apiCall(
'site-sections',
'update_info_section',
{
section,
...data
}
);
}

export async function getNotesList(unitId = null, options = {}) {
return getRequest(
'notes',
'list',
unitId ? { unit_id: unitId } : {},
options
);
}

export async function downloadNoteSelectionPdf(noteId, selectedHtml, selectedText) {
  const headers = {
    'Content-Type': 'application/json',
    'X-App-Route': typeof window !== 'undefined' ? window.location.pathname || '/notes/read' : '/notes/read'
  };
  if (csrfToken) headers['X-CSRF-Token'] = csrfToken;
  const response = await fetch(API_BASE + '?module=notes&path=export_selection_pdf', {
    method: 'POST',
    credentials: 'include',
    headers,
    body: JSON.stringify({ note_id: noteId, selected_html: selectedHtml, selected_text: selectedText })
  });
  if (!response.ok) {
    let message = 'We could not create your PDF. Please try again.';
    try { const data = await response.json(); message = data?.error || data?.message || message; } catch {}
    const error = new Error(message);
    error.status = response.status;
    throw error;
  }
  return response.blob();
}

export async function getNoteDetail(id) {
return getRequest('notes', 'detail', {
id
});
}

export async function getNoteBySlug(slug) {
return getRequest('notes', 'detail', {
slug
});
}

export async function getRelatedNotes(noteId) {
return getRequest('notes', 'related', {
note_id: noteId
});
}

export async function getNoteToc(noteId) {
return getRequest('notes', 'toc', {
note_id: noteId
});
}

export async function getReadingProgress(noteId) {
return getRequest('notes', 'reading_progress', {
note_id: noteId
});
}

export async function createNoteLearningThread(noteId, question) {
return apiCall('note-learning', 'create_thread', {
note_id: noteId,
question
});
}

export async function getNoteLearningThread(id) {
return getRequest('note-learning', 'thread', { id });
}

export async function getNoteLearningThreads(limit = 25) {
return getRequest('note-learning', 'threads', { limit });
}

export async function saveNoteLearningExchange(threadId, messages) {
return apiCall('note-learning', 'save_exchange', {
thread_id: threadId,
messages
});
}

export async function getNoteTrialQuestions(noteId) {
return getRequest('note-learning', 'trial_questions', { note_id: noteId });
}

export async function checkNoteTrialAnswer(noteId, questionId, selectedOption) {
return apiCall('note-learning', 'check_trial_answer', {
note_id: noteId,
question_id: questionId,
selected_option: selectedOption
});
}

export async function saveReadingProgress(
noteId,
scrollPercentage,
scrollPosition,
timeSpent
) {
return apiCall('notes', 'save_progress', {
note_id: noteId,
scroll_percentage: scrollPercentage,
scroll_position: scrollPosition,
time_spent: timeSpent
});
}

export async function getContinueReading(limit = 10) {
return getRequest('notes', 'continue_reading', {
limit
});
}

export async function getNoteDownloadUrl(id) {
return getRequest('notes', 'download_url', {
id
});
}

export async function getNotePreview(noteId) {
const data = await getRequest(
'notes',
'detail',
{
id: noteId
}
);

return {
content_preview: data?.content_preview,
read_time: data?.read_time,
title: data?.title
};
}

export async function getNoteContent(noteId) {
return getRequest('notes', 'detail', {
id: noteId
});
}

export async function getNoteInternalLinks(noteId) {
return getRequest(
'notes',
'internal_links',
{
note_id: noteId
}
);
}

export async function listArticles(params = {}) {
return getRequest('articles', 'list', params);
}

export async function getArticleBySlug(slug) {
return getRequest('articles', 'detail', { slug });
}

export async function getContentDetail(type, id) {
return getRequest('content', 'detail', {
type,
id
});
}

export async function getInternalLinks(type, id) {
return getRequest('content', 'links', {
type,
id
});
}

export async function getRelatedContent(type, id) {
return getRequest('content', 'related', {
type,
id
});
}

export async function toggleBookmark(type, id) {
return apiCall(
'content',
'toggle_bookmark',
{
content_type: type,
content_id: id
}
);
}

export async function rateContent(
type,
id,
rating,
difficultyRating
) {
return apiCall('content', 'rate', {
content_type: type,
content_id: id,
rating,
difficulty_rating: difficultyRating
});
}

export async function recordContentView(type, id) {
return apiCall('content', 'view', {
content_type: type,
content_id: id
});
}

export async function listCollections() {
return getRequest('content', 'collections');
}

export async function getCollection(slug) {
return getRequest('content', 'collection', {
slug
});
}

export async function getReactions(type, id) {
return getRequest(
'interactions',
'reactions',
{
content_type: type,
content_id: id
}
);
}

export async function getComments(type, id) {
return getRequest(
'interactions',
'comments',
{
content_type: type,
content_id: id
}
);
}

export async function getEngagementSummary(type, id) {
return getRequest(
'interactions',
'summary',
{
content_type: type,
content_id: id
}
);
}

export async function toggleReaction(
type,
id,
reaction
) {
return apiCall(
'interactions',
'toggle_reaction',
{
content_type: type,
content_id: id,
reaction_type: reaction
}
);
}

export async function addComment(
type,
id,
body,
parentId
) {
return apiCall(
'interactions',
'add_comment',
{
content_type: type,
content_id: id,
body,
parent_comment_id: parentId
}
);
}

export async function editComment(commentId, body) {
return apiCall(
'interactions',
'edit_comment',
{
id: commentId,
body
}
);
}

export async function deleteComment(commentId) {
return apiCall(
'interactions',
'delete_comment',
{
id: commentId
}
);
}

export async function getMyBookmarks() {
return getRequest(
'interactions',
'my_bookmarks'
);
}

export async function getPublicStats(groupId) {
return getRequest(
'interactions',
'get_public_stats',
{ group_id: groupId }
);
}

export async function getPlatformStats() {
return getRequest(
'interactions',
'platform-stats'
);
}

export async function getUserDashboard() {
return getRequest(
'interactions',
'dashboard'
);
}

export async function getPersonalizedDailyChallenge() {
  return getRequest(
    'interactions',
    'personalized-daily-challenge'
  );
}

export async function completePersonalizedDailyChallenge(
  challenge_id,
  source_id
) {
  return apiCall(
    'interactions',
    'complete-personalized-daily-challenge',
    {
      challenge_id,
      source_id
    }
  );
}

export async function getDailyChallenge() {
  return getPersonalizedDailyChallenge();
}

export async function getWeakAreas() {
return getRequest(
'interactions',
'weak-areas'
);
}

export async function getLearningPaths(level) {
return getRequest(
'interactions',
'learning-paths',
{
level
}
);
}

export async function getPersonalRecords() {
return getRequest(
'interactions',
'personal-records'
);
}

export async function getUserAchievements() {
return getRequest(
'interactions',
'get_user_achievements'
);
}

export async function getUserStreak() {
return getRequest(
'interactions',
'get_user_streak'
);
}

export async function getLeaderboard(
level,
limit = 20
) {
return getRequest(
'interactions',
'leaderboard',
{
level,
limit
}
);
}

export async function getRecallSession(unitId) {
return getRequest(
'recall',
'session',
{
unit_id: unitId
}
);
}

export async function checkRecallSession(unitId) {
return getRequest(
'recall',
'session_check',
{
unit_id: unitId
}
);
}

export async function continueRecallSession(sessionId) {
return apiCall(
'recall',
'continue',
{
session_id: sessionId
}
);
}

export async function submitRecallAnswer(
sessionId,
questionId,
answer
) {
return apiCall(
'recall',
'answer',
{
session_id: sessionId,
question_id: questionId,
user_answer: answer
}
);
}

export async function completeRecallSession(sessionId) {
return apiCall(
'recall',
'complete',
{
session_id: sessionId
}
);
}

export async function getRecallStats() {
return getRequest('recall', 'stats');
}

export async function getRecallAchievements() {
return getRequest('recall', 'achievements');
}

export async function getRecallDashboard() {
return getRequest('recall', 'dashboard');
}

export async function getRecallTopics(filters = {}) {
const params = typeof filters === 'string' ? { group_id: filters } : (filters || {});
return getRequest(
'recall',
'topics',
params
);
}

export async function getSelectedLevel() {
return getRequest(
'recall',
'selected_level'
);
}

export async function setSelectedLevel(level) {
return apiCall(
'recall',
'set_selected_level',
{
level
}
);
}

export async function getNotifications(params = {}) {
return getRequest(
'recall',
'notifications',
params
);
}

export async function markNotificationRead(id) {
return apiCall(
'recall',
'notification_read',
{
notification_id: id
}
);
}

export async function markAllNotificationsRead() {
return apiCall(
'recall',
'notification_read_all',
{}
);
}

export async function dismissNotification(id) {
return apiCall(
'recall',
'notification_dismiss',
{
notification_id: id
}
);
}

export async function getNotificationPreferences() {
return getRequest(
'profile',
'notification_preferences'
);
}

export async function updateNotificationPreference(
module,
fields
) {
return apiCall('profile', 'update_notification_preferences', {
module,
...fields
});
}

export async function getClassroomLevels() {
return getRequest(
'classroom',
'levels'
);
}

export async function getClassroomTopics(
groupId,
level
) {
return getRequest(
'classroom',
'topics',
{
group_id: groupId,
level
}
);
}

export async function listClassrooms(
unitId,
groupId
) {
return getRequest(
'classroom',
'list',
{
unit_id: unitId,
group_id: groupId
}
);
}

export async function getLiveClassroomFeed() {
return getRequest(
'classroom',
'live_feed'
);
}

export async function getClassroomRoom(roomId) {
return getRequest(
'classroom',
'room',
{
room_id: roomId
}
);
}

export async function getClassroomMessages(roomId) {
return getRequest(
'classroom',
'messages',
{
room_id: roomId
}
);
}

export async function getClassroomParticipants(roomId) {
return getRequest(
'classroom',
'participants',
{
room_id: roomId
}
);
}

export async function getClassroomWhiteboardConfig(roomId, userId) {
  return getRequest('classroom', 'whiteboard_config', { room_id: roomId }, { requestScope: userId });
}

export async function getClassroomWhiteboardSnapshot(roomId, userId) {
  return getRequest('classroom', 'whiteboard_snapshot', { room_id: roomId }, { requestScope: userId });
}

export async function getClassroomWhiteboardHistory(roomId, userId) {
  return getRequest('classroom', 'whiteboard_history', { room_id: roomId }, { requestScope: userId });
}

export async function getClassroomWhiteboardArchives(roomId, userId) {
  return getRequest('classroom', 'whiteboard_archives', { room_id: roomId }, { requestScope: userId });
}

export async function saveClassroomWhiteboardSnapshot(roomId, title) {
  return apiCall('classroom', 'whiteboard_archive', {
    room_id: roomId,
    title,
    request_id: globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(36).slice(2)}`
  });
}

export async function applyClassroomWhiteboardOperation(roomId, operation) {
  return apiCall('classroom', 'whiteboard_operation', {
    room_id: roomId,
    operation,
    operation_id: globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(36).slice(2)}`
  });
}

export async function joinClassroom(roomId) {
return apiCall(
'classroom',
'join',
{
room_id: roomId
}
);
}

export async function leaveClassroom(roomId) {
return apiCall(
'classroom',
'leave',
{
room_id: roomId
}
);
}

export async function sendClassroomMessage(
roomId,
message
) {
return apiCall(
'classroom',
'send_message',
{
room_id: roomId,
message
}
);
}

export async function raiseHand(
roomId,
raise
) {
return apiCall(
'classroom',
'raise_hand',
{
room_id: roomId,
raise
}
);
}

export async function applyAsTutor(
level,
className,
subjects,
qualifications,
experience
) {
return apiCall(
'classroom',
'tutor_apply',
{
level,
class_name: className,
subjects,
qualifications,
experience
}
);
}

export async function toggleClassroomMute(
roomId,
targetUserId,
mute
) {
return apiCall(
'classroom',
'toggle_mute',
{
room_id: roomId,
target_user_id: targetUserId,
mute
}
);
}

export async function endClassroom(roomId) {
return apiCall(
'classroom',
'end_room',
{
room_id: roomId
}
);
}

export async function shareClassroomResource(
roomId,
fileId
) {
return apiCall(
'classroom',
'share_resource',
{
room_id: roomId,
file_id: fileId
}
);
}

export async function fileClassroomComplaint(
roomId,
complaintType,
description
) {
return apiCall(
'classroom',
'file_complaint',
{
room_id: roomId,
complaint_type: complaintType,
description
}
);
}

export async function reviewTutorApplication(
applicationId,
action,
extra = {}
) {
return apiCall(
'classroom',
'tutor_review',
{
application_id: applicationId,
action,
...extra
}
);
}

export async function getTutorStatus() {
return getRequest(
'classroom',
'tutor_status'
);
}

export async function getTutorRooms() {
return getRequest(
'classroom',
'tutor_rooms'
);
}

export async function createClassroom(payload) {
return apiCall(
'classroom',
'create',
payload
);
}

export async function adminListRooms(filters = {}) {
return getRequest(
'classroom',
'admin_list_rooms',
filters
);
}

export async function adminListApplications(status) {
return getRequest(
'classroom',
'admin_list_applications',
status ? { status } : {}
);
}

export async function adminListComplaints(status) {
return getRequest(
'classroom',
'admin_list_complaints',
status ? { status } : {}
);
}

export async function adminResolveComplaint(
complaintId,
status,
resolution
) {
return apiCall(
'classroom',
'admin_resolve_complaint',
{
complaint_id: complaintId,
status,
resolution
}
);
}

export async function globalSearch(
q,
extraParams = {}
) {
const params = {
q,
...extraParams
};

return getRequest(
'search',
'global',
params
);
}

export async function searchNotes(
query,
limit = 20
) {
return getRequest(
'notes',
'search',
{
q: query,
limit
}
);
}

export async function getProfile() {
return getRequest(
'profile',
'get_profile'
);
}

export async function saveOnboarding(payload) {
return apiCall(
'profile',
'save_onboarding',
payload
);
}

export async function updateClass(class_name) {
return apiCall(
'profile',
'update_class',
{
class_name
}
);
}

export async function switchClass(group_id) {
return apiCall(
'profile',
'switch_class',
{
group_id
}
);
}

export async function requestLevelChange(
track,
className,
reason
) {
return apiCall(
'profile',
'request_level_change',
{
requested_track: track,
requested_class: className,
reason
}
);
}

export async function getClassSequence(track) {
return getRequest(
'profile',
'class_sequence',
{
track
}
);
}

export async function getPharmacyPrograms() {
return getRequest(
'profile',
'pharmacy_programs'
);
}

export async function getLevelChangeStatus() {
return getRequest(
'profile',
'level_change_status'
);
}

export async function getPendingLevelChanges() {
return getRequest(
'profile',
'pending_level_changes'
);
}

export async function reviewLevelChange(
request_id,
action
) {
return apiCall(
'profile',
'review_level_change',
{
request_id,
action
}
);
}

export async function adminUpdateProfile(
user_id,
track,
class_name
) {
return apiCall(
'profile',
'admin_update_profile',
{
user_id,
track,
class_name
}
);
}

export async function getDevices() {
return getRequest(
'profile',
'devices'
);
}

export async function updateDeviceMetadata(device) {
return apiCall('profile', 'update_device_metadata', device || {});
}

export async function revokeDevice(session_id) {
return apiCall(
'profile',
'revoke_device',
{
session_id
}
);
}

export async function getProfileNotificationPreferences() {
return getRequest(
'profile',
'notification_preferences'
);
}

export async function updateProfileNotificationPreference(module, settings = {}) {
return apiCall(
'profile',
'update_notification_preferences',
{
module,
...settings
}
);
}

export async function getNotificationSettings() {
return getProfileNotificationPreferences();
}

export async function saveNotificationSettings(preferences = {}) {
const entries = Object.entries(preferences);

const results = await Promise.all(
entries.map(([module, settings]) =>
updateProfileNotificationPreference(module, settings || {})
)
);

return {
success: true,
preferences: results
};
}

export async function getSettingsBundle() {
return getRequest(
'profile',
'settings_bundle'
);
}

export async function getReferralStats(period = 15) {
return getRequest('profile', 'referral_stats', { period });
}

export async function requestReferralPayout(payload) {
return apiCall('profile', 'request_referral_payout', payload, 'POST');
}

export async function getCertificates() {
return getRequest(
'profile',
'certificates'
);
}

export async function getBillingSummary() {
return getRequest(
'profile',
'billing_summary'
);
}

export async function getSubscriptionPlans() {
return getRequest('subscriptions', 'plans');
}

export async function checkPremiumStatus() {
return getRequest('subscriptions', 'check_premium');
}

export async function getApiKeys() {
return getRequest(
'profile',
'api_keys'
);
}

export async function getWebhooks() {
return getRequest(
'profile',
'webhooks'
);
}

export async function updateBio(bio) {
return apiCall('profile', 'update_bio', {
bio
});
}

export async function updatePreferences(updates) {
return apiCall('profile', 'update_preferences', updates);
}

export async function createApiKey(name) {
return apiCall('profile', 'create_api_key', {
name
});
}

export async function revokeApiKey(key_id) {
return apiCall('profile', 'revoke_api_key', {
key_id
});
}

export async function createWebhook(url, events) {
return apiCall('profile', 'create_webhook', {
url,
events
});
}

export async function updateWebhook(
webhook_id,
updates
) {
return apiCall('profile', 'update_webhook', {
webhook_id,
...updates
});
}

export async function deleteWebhook(webhook_id) {
return apiCall('profile', 'delete_webhook', {
webhook_id
});
}

export async function testWebhook(webhook_id) {
return apiCall('profile', 'test_webhook', {
webhook_id
});
}

export async function saveParentGuardian(payload) {
return apiCall('profile', 'save_parent_guardian', payload);
}

export async function requestDataExport() {
return apiCall('profile', 'request_data_export', {});
}

export async function requestAccountDeletion() {
return apiCall('profile', 'request_account_deletion', {});
}

export async function getCurriculumLevels() {
return getRequest(
'curriculum',
'levels'
);
}

export async function getGroups(levelId) {
return getRequest(
'curriculum',
'groups',
{
level_id: levelId
}
);
}

export async function getUnits(filters = {}) {
return getRequest(
'curriculum',
'units',
filters
);
}

export async function getUnitBreadcrumb(unitId) {
return getRequest(
'curriculum',
'breadcrumb',
{
unit_id: unitId
}
);
}

export async function getQuizTopics(unitId, noteId = null, activityScope = null) {
return getRequest(
'quiz',
'get_quiz_topics',
{
unit_id: unitId,
note_id: noteId,
activity_scope: activityScope
}
);
}

export async function listQuizTopics(groupId, options = {}) {
return getRequest(
'quiz',
'list_quiz_topics',
groupId
? { group_id: groupId }
: {},
options
);
}

export async function getQuizBlock(
unitId,
block,
noteId = null,
activityScope = null,
challengeId = null
) {
return getRequest(
'quiz',
'get_quiz_block',
{
unit_id: unitId,
block_number: block,
note_id: noteId,
activity_scope: activityScope,
challenge_id: challengeId
}
);
}

export async function checkQuizAnswer(payload) {
return apiCall(
'quiz',
'quiz_check_answer',
payload
);
}

export async function startQuizSession(
unitId,
block,
state = {}
) {
return apiCall(
'quiz',
'quiz_start_session',
{
unit_id: unitId,
block_number: block,
...state
}
);
}

export async function trackTabSwitch(
unitId,
block,
idempotencyKey = null,
noteId = null,
activityScope = null
) {
return apiCall(
'quiz',
'quiz_tab_switch',
{
unit_id: unitId,
block_number: block,
idempotency_key: idempotencyKey,
note_id: noteId,
activity_scope: activityScope
}
);
}

export async function submitQuizWithSession(
unitId,
block,
answers,
timeTaken,
idempotencyKey = null,
noteId = null,
activityScope = null
) {
return apiCall(
'quiz',
'quiz_submit_with_session',
{
unit_id: unitId,
block_number: block,
answers,
time_taken: timeTaken,
idempotency_key: idempotencyKey,
note_id: noteId,
activity_scope: activityScope
}
);
}

export async function getQuizSessionStatus(
unitId = null,
blockNumber = null,
noteId = null,
activityScope = null
) {
return getRequest(
'quiz',
'quiz_session_status',
{
...(unitId ? { unit_id: unitId } : {}),
...(blockNumber !== null ? { block_number: blockNumber } : {}),
...(noteId ? { note_id: noteId } : {}),
...(activityScope ? { activity_scope: activityScope } : {})
}
);
}

export async function addQuizQuestionsBatch(
unitId,
questions
) {
return apiCall(
'quiz',
'add_quiz_questions_batch',
{
unit_id: unitId,
questions
}
);
}

export async function getQuizAttempt(attemptId) {
  return getRequest('quiz', 'quiz_attempt', { attempt_id: attemptId });
}

export async function getQuizReviewQueue() {
  return getRequest('quiz', 'quiz_review_queue');
}

export async function gradeQuizSubmission(answerId, marksAwarded, teacherFeedback = '') {
  return apiCall('quiz', 'quiz_grade_submission', {
    answer_id: answerId,
    marks_awarded: marksAwarded,
    teacher_feedback: teacherFeedback
  });
}

export async function getPastPapers(
filters = {},
options = {}
) {
return getRequest(
'past-papers',
'get_papers',
filters,
options
);
}

export async function getPastPaper(id) {
return getRequest(
'past-papers',
'get_paper',
{
id
}
);
}

export async function getPastPaperFilterOptions() {
return getRequest(
'past-papers',
'get_filter_options'
);
}

export async function getPastPaperDownloadUrl(id) {
return getRequest(
'past-papers',
'get_download_url',
{
id
}
);
}

export async function addPastPaper(data) {
return apiCall(
'past-papers',
'add_paper',
data
);
}

export async function addPastPapersBatch(papers) {
return apiCall(
'past-papers',
'add_papers_batch',
{
papers
}
);
}

export async function deletePastPaper(id) {
return apiCall(
'past-papers',
'delete_paper',
{
id
}
);
}

export async function trackPastPaperDownload(id) {
return apiCall(
'past-papers',
'track_download',
{
id
}
);
}

export async function getFlashcards(
filters = {}
) {
return getRequest(
'flashcards',
'list',
filters
);
}

export async function getFlashcardDecks(
filters = {},
options = {}
) {
return getRequest(
'flashcards',
'decks',
filters,
options
);
}

export async function getFlashcardDeck(deckId) {
return getRequest(
'flashcards',
'deck',
{
deck_id: deckId
}
);
}

export async function getFlashcardActiveSession(
deckId
) {
return getRequest(
'flashcards',
'active_session',
deckId
? { deck_id: deckId }
: {}
);
}

export async function getAdaptiveFlashcardDecks() {
return getRequest(
'flashcards',
'adaptive_decks'
);
}

export async function startFlashcardSession(
deckId,
mode,
challenge_id = null,
sourceNoteId = null,
activityScope = null,
unitId = null
) {
return apiCall(
'flashcards',
'start_session',
{
deck_id: deckId,
mode,
challenge_id,
source_note_id: sourceNoteId,
activity_scope: activityScope,
unit_id: unitId
}
);
}

export async function updateFlashcardSession(
sessionId,
cardId,
userAnswer,
index,
checkType = 'answer'
) {
return apiCall(
'flashcards',
'update_session',
{
session_id: sessionId,
card_id: cardId,
user_answer: userAnswer,
check_type: checkType,
current_index: index
}
);
}

export async function completeFlashcardSession(
sessionId
) {
return apiCall(
'flashcards',
'complete_session',
{
session_id: sessionId
}
);
}

export async function checkFlashcardAnswer(
cardId,
answer,
checkType
) {
return apiCall(
'flashcards',
'check_answer',
{
flashcard_id: cardId,
user_answer: answer,
check_type: checkType
}
);
}

export async function createFlashcardDeck(
payload
) {
return apiCall(
'flashcards',
'create_deck',
payload
);
}

export async function updateFlashcardDeck(
deckId,
updates
) {
return apiCall(
'flashcards',
'update_deck',
{
deck_id: deckId,
...updates
}
);
}

export async function deleteFlashcardDeck(deckId) {
return apiCall(
'flashcards',
'delete_deck',
{
deck_id: deckId
}
);
}

export async function addFlashcardCards(
deckId,
cards
) {
return apiCall(
'flashcards',
'add_cards',
{
deck_id: deckId,
cards
}
);
}

export async function removeFlashcardCard(cardId) {
return apiCall(
'flashcards',
'remove_card',
{
card_id: cardId
}
);
}

export async function getKnownFlashcards(options = {}) {
return getRequest(
'flashcards',
'known',
{},
options
);
}

export async function toggleFlashcardKnown(
flashcardId
) {
return apiCall(
'flashcards',
'toggle_known',
{
flashcard_id: flashcardId
}
);
}

export async function rateFlashcard(
flashcardId,
difficulty
) {
return apiCall(
'flashcards',
'rate',
{
flashcard_id: flashcardId,
difficulty
}
);
}

export async function toggleFlashcardBookmark(
flashcardId
) {
return apiCall(
'flashcards',
'toggle_bookmark',
{
flashcard_id: flashcardId
}
);
}

export async function getFlashcardProgress() {
return getRequest(
'flashcards',
'progress'
);
}

export async function getGlossaryTerms(
level,
category,
search
) {
return getRequest(
'glossary',
'list',
{
level,
category,
search
}
);
}

export async function getGlossaryTerm(
slug,
level
) {
return getRequest(
'glossary',
'term',
{
slug,
level
}
);
}

export async function getGlossaryCategories(level) {
return getRequest(
'glossary',
'categories',
{
level
}
);
}

export async function getPdfsByLevel(unitId, activeGroupId = null, requestScope = activeGroupId, options = {}) {
const params = {};
if (unitId) params.unit_id = unitId;
// Only send a real curriculum group ID to the backend. requestScope is a
// client-side deduplication key and may also contain level/class fallback text.
if (activeGroupId) params.group_id = activeGroupId;

const data = await getRequest(
'pdf-resources',
'list',
params,
{ requestScope, ...options }
);
return Array.isArray(data) ? data : (Array.isArray(data?.pdfs) ? data.pdfs : []);
}

export async function getPdfDownloadUrl(pdfId) {
return getRequest('pdf-resources', 'download_url', { id: pdfId });
}

export async function downloadPdf(pdfId) {
return getRequest('pdf-resources', 'download', { id: pdfId });
}

export async function trackPdfPreview(pdfId) {
return apiCall(
'pdf-resources',
'track_preview',
{
pdf_id: pdfId
}
);
}

export async function trackPdfDownload(pdfId) {
return apiCall(
'pdf-resources',
'track_download',
{
pdf_id: pdfId
}
);
}

export async function getResources(
filters = {}
) {
return getRequest(
'notes',
'list',
filters
);
}

export async function getFilterOptions() {
return getRequest(
'notes',
'get_filter_options'
);
}

export async function listTutors(
filters = {}
) {
return getRequest(
'tutors',
'list',
filters
);
}

export async function getTutorDetail(profileId) {
return getRequest(
'tutors',
'detail',
{
profile_id: profileId
}
);
}

export async function getMyTutorProfile() {
return getRequest(
'tutors',
'my_profile'
);
}

export async function createOrUpdateTutorProfile(
payload
) {
return apiCall(
'tutors',
'create_profile',
payload
);
}

export async function updateTutorEmployment(
employment
) {
return apiCall(
'tutors',
'update_employment',
{
employment
}
);
}

export async function uploadVerification(
fileId,
verificationType
) {
return apiCall(
'tutors',
'upload_verification',
{
file_id: fileId,
verification_type: verificationType
}
);
}

export async function activateListing(
profileId,
paymentId
) {
return apiCall(
'tutors',
'activate_listing',
{
profile_id: profileId,
payment_id: paymentId
}
);
}

export async function sendContactRequest(
tutorUserId,
message
) {
return apiCall(
'tutors',
'contact',
{
tutor_id: tutorUserId,
message
}
);
}

export async function respondContactRequest(
requestId,
action
) {
return apiCall(
'tutors',
'respond_contact',
{
request_id: requestId,
action
}
);
}

export async function submitContact(formData) {
return apiCall(
'contact',
'submit_contact',
{
formData
}
);
}

export async function subscribeNewsletter(email) {
return apiCall(
'contact',
'subscribe_newsletter',
{
formData: {
email
}
}
);
}

export async function requestChat() {
return apiCall(
'chat',
'request_chat',
{}
);
}

export async function getChatMessages(roomId) {
return getRequest(
'chat',
'get_chat_messages',
{
room_id: roomId
}
);
}

export async function sendChatMessage(
roomId,
message
) {
return apiCall(
'chat',
'send_chat_message',
{
room_id: roomId,
message
}
);
}

export async function deleteChatMessage(messageId) {
return apiCall(
'chat',
'delete_chat_message',
{
message_id: messageId
}
);
}

export async function checkAdminOnline() {
return getRequest(
'chat',
'check_admin_online'
);
}

export async function updateUserPresence() {
return apiCall(
'chat',
'update_user_presence',
{}
);
}

export async function adminGetPendingRequests() {
return getRequest(
'chat',
'admin_get_pending_requests'
);
}

export async function adminAcceptChat(roomId) {
return apiCall(
'chat',
'admin_accept_chat',
{
room_id: roomId
}
);
}

export async function adminRejectChat(roomId) {
return apiCall(
'chat',
'admin_reject_chat',
{
room_id: roomId
}
);
}

export async function adminUpdatePresence(
isOnline,
isBusy
) {
return apiCall(
'chat',
'admin_update_presence',
{
is_online: isOnline,
is_busy: isBusy
}
);
}

export async function adminGetActiveChats() {
return getRequest(
'chat',
'admin_get_active_chats'
);
}

export async function uploadFile(formData) {
return apiCall(
'upload',
'file',
formData,
'POST',
true
);
}

export async function deleteUserFile(fileId) {
return deleteRequest(
'upload',
'file',
{
file_id: fileId
}
);
}

export async function getUserFiles(category) {
return getRequest(
'upload',
'files',
category
? { category }
: {}
);
}

export async function uploadProfilePicture(
formData
) {
return apiCall(
'profile-picture',
'upload',
formData,
'POST',
true
);
}

export async function deleteProfilePicture() {
return deleteRequest(
'profile-picture',
'picture',
{}
);
}

export async function getProfilePicture(userId) {
return getRequest(
'profile-picture',
'picture',
userId
? { user_id: userId }
: {}
);
}

export async function getWeeklyChallengeStatus(
weekStart = null
) {
return getRequest(
'interactions',
'weekly-challenge',
weekStart ? { week_start: weekStart } : {}
);
}

export async function submitWeeklyChallenge(
weekStart,
selectedOption
) {
return apiCall(
'interactions',
'submit-weekly-challenge',
{
week_start: weekStart,
selected_option: selectedOption
}
);
}

export async function getCommunityActivity() {
return getRequest(
'community',
'activity'
);
}

export async function getAdminStats() {
return getRequest(
'admin',
'stats'
);
}

export async function getResourceSubmissions() {
return getRequest(
'admin',
'submissions'
);
}

export async function getSubmissions() {
return getResourceSubmissions();
}

export async function approveResource(
submissionId,
action,
unitId
) {
return apiCall(
'admin',
'approve_resource',
{
submissionId,
action,
unit_id: unitId
}
);
}

export async function getContactMessages() {
return getRequest(
'admin',
'messages'
);
}

export async function getAdminUsers() {
return getRequest(
'admin',
'get_admin_users'
);
}

export async function listAllUsers() {
return getRequest(
'admin',
'list_users'
);
}

export async function getNewsletterSubscribers() {
return getRequest(
'admin',
'get_newsletter_subscribers'
);
}

export async function getDonations() {
return getRequest(
'admin',
'get_donations'
);
}

export async function getPageActivity() {
return getRequest(
'admin',
'get_page_activity'
);
}

export async function getAppFeatures(
pageId = 'all'
) {
return getRequest(
'admin',
'get_app_features',
{
page_id: pageId
}
);
}

export async function getUserActivityTrace() {
return getRequest(
'admin',
'get_user_activity_trace'
);
}

export async function getAuditLog() {
return getRequest(
'admin',
'get_audit_log'
);
}

export async function updateUserRole(
userId,
role
) {
return apiCall(
'admin',
'update_user_role',
{
userId,
role
}
);
}

export async function updateUserLock(
userId,
lock,
reason
) {
return apiCall(
'admin',
'update_user_lock',
{
userId,
lock,
reason
}
);
}

export async function updateUserRestriction(
userId,
restrictionType,
reason,
durationHours
) {
return apiCall(
'admin',
'update_user_restriction',
{
userId,
restriction_type: restrictionType,
reason,
duration_hours: durationHours
}
);
}

export async function updateAppFeature(
featureKey,
settings,
isEnabled
) {
return apiCall(
'admin',
'update_app_feature',
{
feature_key: featureKey,
settings,
is_enabled: isEnabled
}
);
}

export async function deleteQuizTopic(unitId) {
return apiCall(
'admin',
'delete_quiz_topic',
{
unit_id: unitId
}
);
}

export async function setupMfa() {
return apiCall(
'admin',
'setup_mfa',
{}
);
}

export async function confirmMfa(code) {
return apiCall(
'admin',
'confirm_mfa',
{
code
}
);
}

export async function disableMfa(userId) {
return apiCall(
'admin',
'disable_mfa',
{
userId
}
);
}

export async function fetchLabTools() {
return getRequest(
'lab',
'tools'
);
}

export async function fetchLabDrugs(level) {
return getRequest(
'lab',
'drugs',
level
? { level }
: {}
);
}

export async function fetchLabInteraction(
drugAId,
drugBId
) {
return getRequest(
'lab',
'interactions',
{
drug_a_id: drugAId,
drug_b_id: drugBId
}
);
}

export async function fetchLabPathways(level) {
return getRequest(
'lab',
'pathways',
level
? { level }
: {}
);
}

export async function fetchLabPathway(slug) {
return getRequest(
'lab',
'pathway_by_slug',
{
slug
}
);
}

export async function fetchLabCases(
level,
difficulty
) {
return getRequest(
'lab',
'cases',
{
level,
difficulty
}
);
}

export async function fetchLabCase(id) {
return getRequest(
'lab',
'case_by_id',
{
id
}
);
}

export async function submitLabScore(
caseId,
score,
maxScore
) {
return apiCall(
'lab',
'submit_score',
{
case_id: caseId,
score,
max_score: maxScore
}
);
}

export async function fetchLabFormulas(
level,
drug
) {
return getRequest(
'lab',
'formulas',
{
level,
drug
}
);
}

export async function getContentGuideImage(
level,
className
) {
const params = {
level
};

if (className) {
params.class_name = className;
}

return getRequest(
'content-guide-images',
'image',
params
);
}

export async function getContentGuideImages() {
return getRequest(
'content-guide-images',
'images'
);
}

export async function updateContentGuideImage(
level,
className,
imageUrl,
fallbackColor,
altText
) {
return apiCall(
'content-guide-images',
'image',
{
level,
class_name: className,
image_url: imageUrl,
fallback_color: fallbackColor,
alt_text: altText
}
);
}

export async function deleteContentGuideImage(
level,
className
) {
return apiCall(
'content-guide-images',
'image',
{
level,
class_name: className
}
);
}

export async function submitResource(payload) {
return apiCall(
'resources',
'submit_resource',
{
payload
}
);
}

export async function getAllRatings() {
return getRequest(
'interactions',
'get_all_ratings'
);
}

export async function trackEvent(
eventName,
eventData = {}
) {
return apiCall(
'interactions',
'track_event',
{
event_name: eventName,
event_data: eventData
}
);
}

export async function recordDailyVisit() {
return apiCall(
'interactions',
'record_daily_visit',
{}
);
}

export async function submitMood(
mood,
message
) {
return apiCall(
'interactions',
'submit_mood',
{
mood,
message
}
);
}

export async function saveAchievement(badge) {
return apiCall(
'interactions',
'save_achievement',
{
badge
}
);
}

export async function saveQuizState(state) {
return apiCall(
'interactions',
'save_quiz_state',
{
state
}
);
}

export async function getQuizState() {
return getRequest(
'interactions',
'get_quiz_state'
);
}

export async function clearQuizState() {
return apiCall(
'interactions',
'clear_quiz_state',
{}
);
}

export async function getRecentViews(
limit = 5
) {
return getRequest(
'interactions',
'get_recent_views',
{
limit
}
);
}

export async function getUserRatings() {
return getRequest(
'interactions',
'get_user_ratings'
);
}

export async function getUserFavorites() {
return getRequest(
'interactions',
'get_user_favorites'
);
}

export async function getNoteReactions(noteId) {
return getRequest(
'interactions',
'reactions',
{
content_type: 'note',
content_id: noteId
}
);
}

export async function toggleNoteReaction(
noteId,
reactionType
) {
return apiCall(
'interactions',
'toggle_reaction',
{
content_type: 'note',
content_id: noteId,
reaction_type: reactionType
}
);
}

export async function toggleFavorite(resourceId) {
return apiCall(
'interactions',
'toggle_favorite',
{
resource_id: resourceId
}
);
}

export async function recordView(resourceId) {
return apiCall(
'interactions',
'record_view',
{
resource_id: resourceId
}
);
}

export async function recordDownload(resourceId) {
return apiCall(
'interactions',
'record_download',
{
resource_id: resourceId
}
);
}

export async function submitRating(
resourceId,
rating
) {
return apiCall(
'interactions',
'submit_rating',
{
resource_id: resourceId,
rating
}
);
}

export async function likeResource(resourceId) {
return apiCall(
'interactions',
'like_resource',
{
resource_id: resourceId
}
);
}

export async function commentResource(
resourceId,
comment
) {
return apiCall(
'interactions',
'comment_resource',
{
resource_id: resourceId,
comment
}
);
}

export async function getResourceInteractions(
resourceId
) {
return getRequest(
'interactions',
'get_resource_interactions',
{
resource_id: resourceId
}
);
}

export async function getPaperStats(paperId) {
return getRequest(
'past-papers',
'get_user_stats',
{
paper_id: paperId
}
);
}

export async function togglePaperBookmark(
paperId
) {
return apiCall(
'past-papers',
'toggle_bookmark',
{
paper_id: paperId
}
);
}

export async function getBookmarkedPapers(
page = 1,
limit = 20
) {
return getRequest(
'past-papers',
'get_bookmarked',
{
page,
limit
}
);
}

export async function trackPaperView(paperId) {
return apiCall(
'past-papers',
'track_view',
{
paper_id: paperId
}
);
}

export async function getDownloadHistory(
page = 1,
limit = 20
) {
return getRequest(
'past-papers',
'get_download_history',
{
page,
limit
}
);
}

export async function trackPaperDownloadAttempt(paperId, status, reason = null) {
return apiCall('past-papers', 'track_download_attempt', {
  paper_id: paperId || null,
  status,
  reason
});
}

export async function getDownloadAttemptSummary() {
return getRequest('past-papers', 'get_download_attempts');
}

export async function getPaperReviews(
paperId,
page = 1,
limit = 20
) {
return getRequest(
'past-papers',
'get_reviews',
{
paper_id: paperId,
page,
limit
}
);
}

export async function ratePaper(
paperId,
rating,
comment = null
) {
return apiCall(
'past-papers',
'rate_paper',
{
paper_id: paperId,
rating,
comment
}
);
}

export async function deletePaperReview(
paperId
) {
return apiCall(
'past-papers',
'delete_review',
{
paper_id: paperId
}
);
}

export async function updateDisplayName(
displayName
) {
return apiCall(
'profile',
'update_display_name',
{
display_name: displayName
}
);
}

export async function getPaperFilterPresets() {
return getRequest(
'past-papers',
'get_presets'
);
}

export async function savePaperFilterPreset(
name,
filters
) {
return apiCall(
'past-papers',
'save_preset',
{
name,
filters
}
);
}

export async function deletePaperFilterPreset(
presetId
) {
return apiCall(
'past-papers',
'delete_preset',
{
preset_id: presetId
}
);
}

export async function getRecallDueQueue(
limit = 20
) {
return getRequest(
'recall',
'due_queue',
{
limit
}
);
}

export async function submitRecallConfidence(
sessionId,
questionId,
confidence
) {
return apiCall(
'recall',
'submit_confidence',
{
session_id: sessionId,
question_id: questionId,
confidence
}
);
}

export async function startRecallSession(unitId, challengeId = null, sourceNoteId = null, activityScope = null) {
return apiCall(
'recall',
'start',
{
unit_id: unitId,
challenge_id: challengeId,
note_id: sourceNoteId,
activity_scope: activityScope
}
);
}

export async function getTrendingPapers(
limit = 6
) {
return getRequest(
'past-papers',
'get_trending',
{
limit
}
);
}

export async function getRecommendedPapers(
limit = 6
) {
return getRequest(
'past-papers',
'get_recommended',
{
limit
}
);
}

export async function getCurriculumTree(groupId = null) {
  return getRequest('curriculum-navigation', 'tree', groupId ? { group_id: groupId } : {});
}

export async function getCurriculumRelatedResources(unitId) {
  return getRequest('curriculum-navigation', 'related_resources', { unit_id: unitId });
}

export async function updateNotificationPreferences(preferences) {
  return apiCall('notifications', 'update_preferences', { preferences }, 'POST');
}

export async function getPasskeys() {
  return getRequest('auth', 'passkey_list');
}

export async function deletePasskey(passkey_id) {
  return apiCall('auth', 'passkey_delete', { passkey_id }, 'POST');
}

export async function renamePasskey(passkey_id, friendly_name) {
  return apiCall('auth', 'passkey_rename', { passkey_id, friendly_name }, 'POST');
}

export async function getResourceOverview(filters = {}) {
  return getRequest('resources', 'overview', filters);
}

export async function getAdConfig() {
  return getRequest('ads', 'config');
}

export async function getAdPriceQuote(placementId, scopeId, durationTierId) {
  return getRequest('ads', 'price_quote', {
    placement_id: placementId,
    scope_id: scopeId,
    duration_tier_id: durationTierId,
  });
}

export async function validateAdCampaignStep(stepKey, form) {
  return apiCall('ads', 'validate_step', {
    step_key: stepKey,
    form,
  });
}

export async function getAd(
  placementCode,
  sessionFingerprint,
  {
    levelId = '',
    className = '',
    pageContext = '',
  } = {}
) {
  return getRequest('ads', 'serve', {
    placement_code: placementCode,
    session_fingerprint: sessionFingerprint,
    level_id: levelId,
    class_name: className,
    page_context: pageContext,
  });
}

export async function recordAdClick(
  impressionId,
  sessionFingerprint = null
) {
  return apiCall(
    'ads',
    'click',
    {
      impression_id: impressionId,
      ...(sessionFingerprint
        ? { session_fingerprint: sessionFingerprint }
        : {}),
    },
    'POST'
  );
}

export async function getAdPlacements() {
  return getRequest('ads', 'placements');
}

export async function getAdCampaigns(filters = {}) {
  return getRequest('ads', 'campaigns', filters);
}

export async function getMyAdCampaigns(filters = {}) {
  return getRequest('ads', 'my_campaigns', filters);
}

export async function createAdAdvertiser(data) {
  return apiCall(
    'ads',
    'create_advertiser',
    data,
    'POST'
  );
}

export async function createAdCampaign(data) {
  return apiCall(
    'ads',
    'create_campaign',
    data,
    'POST'
  );
}

export async function createAdCreative(data) {
  return apiCall(
    'ads',
    'create_creative',
    data,
    'POST'
  );
}

export async function submitAdPlacement(data) {
  return apiCall(
    'ads',
    'submit_placement',
    data,
    'POST'
  );
}

export async function submitAdPayment(
  campaignPlacementId,
  transactionReference,
  paymentMethod
) {
  return apiCall(
    'ads',
    'submit_payment',
    {
      campaign_placement_id: campaignPlacementId,
      transaction_reference: transactionReference,
      payment_method: paymentMethod,
    },
    'POST'
  );
}

export async function verifyAdPayment(
  campaignPlacementId,
  paymentId
) {
  return apiCall(
    'ads',
    'verify_payment',
    {
      campaign_placement_id: campaignPlacementId,
      payment_id: paymentId,
    },
    'POST'
  );
}

export async function reviewAdPlacement(
  campaignPlacementId,
  decision,
  reason = ''
) {
  return apiCall(
    'ads',
    'review',
    {
      campaign_placement_id: campaignPlacementId,
      decision,
      reason,
    },
    'POST'
  );
}

export async function streamAIAssistant(
  messages,
  {
    level = '',
    mode = 'learn',
    pageContext = '',
    noteContext = '',
    signal,
    onChunk,
  } = {}
) {
  const url = `${API_BASE}?module=ai-assistant&path=chat`;

  const headers = {
    'Content-Type': 'application/json',
    'X-App-Route': typeof window !== 'undefined' ? (window.location.pathname || '/') : '/',
  };

  if (csrfToken) {
    headers['X-CSRF-Token'] = csrfToken;
  }

  const response = await fetch(url, {
    method: 'POST',
    headers,
    credentials: 'include',
    signal,
    body: JSON.stringify({
      messages,
      level,
      mode,
      page_context: pageContext,
      note_context: noteContext,
    }),
  });

  if (!response.ok) {
    const text = await response.text();
    let data = {};
    try {
      data = text ? JSON.parse(text) : {};
    } catch {}

    const error = new Error(getErrorMessage(data, response.status));
    error.status = response.status;
    error.data = data;
    throw error;
  }

  if (!response.body) {
    throw new Error('The AI assistant returned no response stream.');
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let fullText = '';

  while (true) {
    const { done, value } = await reader.read();

    if (done) break;

    const chunk = decoder.decode(value, { stream: true });

    if (chunk) {
      fullText += chunk;
      onChunk?.(chunk, fullText);
    }
  }

  const tail = decoder.decode();
  if (tail) {
    fullText += tail;
    onChunk?.(tail, fullText);
  }

  return fullText;
}

export async function createSubscriptionCryptoInvoice(plan_id, return_to = '') {
  return apiCall('subscriptions', 'create_crypto_invoice', { plan_id, return_to }, 'POST');
}

export async function getDonateConfig() {
  return getRequest('donations', 'config');
}

export async function getDonors() {
  return getRequest('donations', 'donors');
}

export async function submitMomoDonation(data) {
  return apiCall('donations', 'submit_momo', data, 'POST');
}


export async function getDynamicActions(pageId = null, context = {}) {
  return getRequest(
    'dynamic-actions',
    'list',
    {
      ...(pageId ? { page_id: pageId } : {}),
      ...(context?.content_type ? { content_type: context.content_type } : {}),
      ...(context?.content_id ? { content_id: context.content_id } : {}),
    }
  );
}


export async function getMaintenanceStatus(route = null, boundaryKey = null) {
  return getRequest('maintenance', 'status', {
    route: route || (typeof window !== 'undefined' ? window.location.pathname : '/'),
    boundary_key: boundaryKey || undefined,
  });
}

export async function startQuizChallenge(challenge_id, idempotency_key) {
  return apiCall('quiz', 'quiz_challenge_start', {
    challenge_id,
    idempotency_key
  });
}

export async function getQuizChallengeSession(session_id) {
  return getRequest('quiz', 'quiz_challenge_session', { session_id });
}

export async function submitQuizChallengeAnswer(
  session_id,
  question_id,
  selected_option,
  idempotency_key
) {
  return apiCall('quiz', 'quiz_challenge_answer', {
    session_id,
    question_id,
    selected_option,
    idempotency_key
  });
}

export async function completeQuizChallenge(session_id, idempotency_key) {
  return apiCall('quiz', 'quiz_challenge_complete', {
    session_id,
    idempotency_key
  });
}


export async function searchQuestionBank(filters = {}) {
  return getRequest('quiz', 'question_bank_search', filters);
}

export async function getTestBlueprints() {
  return getRequest('quiz', 'test_blueprints');
}

export async function saveTestBlueprint(payload) {
  return apiCall('quiz', 'save_test_blueprint', payload);
}

export async function archiveTestBlueprint(blueprint_id) {
  return apiCall('quiz', 'archive_test_blueprint', { blueprint_id });
}

export async function startCustomTest(blueprint_id) {
  return apiCall('quiz', 'start_custom_test', { blueprint_id });
}


export async function trackPageView(page) {
  return apiCall('analytics', 'track_page_view', { page }, 'POST');
}

export async function resolveSecureNavigationToken(token) {
  return getRequest('secure-navigation', 'resolve', { token }, { priority: 'foreground' });
}

export async function createSecureNavigationToken(resource) {
  return apiCall('secure-navigation', 'issue', resource, 'POST');
}

export async function getPdfPreviewUrl(pdfId) {
  return getRequest('pdf-resources', 'preview_url', { id: pdfId });
}

export async function getGuestResourcePreview(type) {
  return getRequest('guest-previews', 'list', { type });
}


export async function getCareerHubPublicInformation() {
  return getRequest('career-hub', 'public_information');
}

export async function getCareerHubTaxonomy() {
  return getRequest('career-hub', 'taxonomy');
}

export async function getCareerHubCandidateProfile() {
  return getRequest('career-hub', 'profile');
}

export async function saveCareerHubCandidateProfile(payload) {
  return apiCall('career-hub', 'save_profile', payload);
}

export async function saveCareerHubCandidatePortfolio(payload) {
  return apiCall('career-hub', 'save_portfolio', payload);
}

export async function deleteCareerHubCandidatePortfolioItem(item_type, item_id) {
  return apiCall('career-hub', 'delete_portfolio_item', { item_type, item_id });
}

export async function submitCareerHubCandidateProfile() {
  return apiCall('career-hub', 'submit_profile', {});
}

export async function acceptCareerHubTerms(policy_id) {
  return apiCall('career-hub', 'accept_terms', { policy_id });
}

export async function getCareerHubCandidateMatches() {
  return getRequest('career-hub', 'matches');
}

export async function getCareerHubCandidateIntroductions() {
  return getRequest('career-hub', 'introductions');
}

export async function respondCareerHubIntroduction(request_id, granted, response = null) {
  return apiCall('career-hub', 'respond_introduction', { request_id, granted, response });
}

export async function withdrawCareerHubIntroduction(request_id, reason = null) {
  return apiCall('career-hub', 'withdraw_introduction', { request_id, reason });
}

export async function getCareerHubOpportunities(filters = {}) {
  return getRequest('career-hub-opportunities', 'list', filters);
}

export async function getCareerHubOpportunity(opportunity_id) {
  return getRequest('career-hub-opportunities', 'detail', { opportunity_id });
}

export async function getCareerHubEmployerWorkspace() {
  return getRequest('career-hub-employers', 'workspace');
}

export async function registerCareerHubEmployer(payload) {
  return apiCall('career-hub-employers', 'register', payload);
}

export async function getCareerHubEmployerVerificationRequirements(country_code, organization_type) {
  return getRequest('career-hub-employers', 'verification_requirements', { country_code, organization_type });
}

export async function acceptCareerHubEmployerTerms(policy_id, employer_id) {
  return apiCall('career-hub-employers', 'accept_terms', { policy_id, employer_id });
}

export async function getCareerHubEmployerMatches(employer_id, opportunity_id) {
  return getRequest('career-hub-employers', 'matches', { employer_id, opportunity_id });
}

export async function getCareerHubEmployerIntroductions(employer_id) {
  return getRequest('career-hub-employers', 'introductions', { employer_id });
}

export async function requestCareerHubIntroduction(match_id, employer_message = null) {
  return apiCall('career-hub-employers', 'request_introduction', { match_id, employer_message });
}

export async function saveCareerHubOpportunityDraft(payload) {
  return apiCall('career-hub-opportunities', 'save_draft', payload);
}

export async function submitCareerHubOpportunity(opportunity_id) {
  return apiCall('career-hub-opportunities', 'submit', { opportunity_id });
}

export async function requestCareerHubCandidateDocumentUpload(payload) {
  return apiCall('career-hub-documents', 'request_upload', payload);
}

export async function finalizeCareerHubCandidateDocumentUpload(document_id) {
  return apiCall('career-hub-documents', 'finalize_upload', { document_id });
}

export async function getCareerHubCandidateDocumentDownload(document_id) {
  return getRequest('career-hub-documents', 'download_document', { document_id });
}

export async function deleteCareerHubCandidateDocument(document_id) {
  return apiCall('career-hub-documents', 'delete_document', { document_id });
}

export async function requestCareerHubEmployerDocumentUpload(payload) {
  return apiCall('career-hub-employer-documents', 'request_upload', payload);
}

export async function finalizeCareerHubEmployerDocumentUpload(document_id) {
  return apiCall('career-hub-employer-documents', 'finalize_upload', { document_id });
}

export async function getCareerHubEmployerDocumentDownload(document_id) {
  return getRequest('career-hub-employer-documents', 'download_document', { document_id });
}

export async function deleteCareerHubEmployerDocument(document_id) {
  return apiCall('career-hub-employer-documents', 'delete_document', { document_id });
}

export async function getCareerHubAdminConfiguration() {
  return getRequest('career-hub-admin', 'configuration');
}

export async function getCareerHubAdminCatalogue() {
  return getRequest('career-hub-admin', 'catalogue');
}

export async function getCareerHubEmployerReviewQueue(status = 'pending_review') {
  return getRequest('career-hub-admin', 'employer_review_queue', { status });
}

export async function getCareerHubRegistryCatalogue() {
  return getRequest('career-hub-registry', 'catalogue');
}

export async function getCareerHubRegistryReviewQueue(status = 'pending_review') {
  return getRequest('career-hub-registry', 'review_queue', { status });
}

export async function runCareerHubEmployerRegistryCheck(employer_id) {
  return apiCall('career-hub-registry', 'run_check', { employer_id });
}

export async function recordCareerHubManualRegistryCheck(payload) {
  return apiCall('career-hub-registry', 'record_manual_check', payload);
}

export async function getCareerHubOpportunityReviewQueue() {
  return getRequest('career-hub-admin', 'opportunity_review_queue');
}

export async function reviewCareerHubEmployer(payload) {
  return apiCall('career-hub-admin', 'review_employer', payload);
}

export async function reviewCareerHubEmployerDocument(payload) {
  return apiCall('career-hub-admin', 'review_employer_document', payload);
}

export async function reviewCareerHubOpportunity(payload) {
  return apiCall('career-hub-admin', 'review_opportunity', payload);
}

export async function reviewCareerHubCandidateDocument(payload) {
  return apiCall('career-hub-admin', 'review_document', payload);
}

export async function saveCareerHubAdminPolicy(payload) {
  return apiCall('career-hub-admin', 'save_policy', payload);
}

export async function activateCareerHubAdminPolicy(policy_id) {
  return apiCall('career-hub-admin', 'activate_policy', { policy_id });
}

export async function createCareerHubFaqVersion() {
  return apiCall('career-hub-admin', 'create_faq_version', {});
}

export async function saveCareerHubFaqItem(payload) {
  return apiCall('career-hub-admin', 'save_faq_item', payload);
}

export async function activateCareerHubFaqVersion(faq_version_id) {
  return apiCall('career-hub-admin', 'activate_faq_version', { faq_version_id });
}

export async function saveCareerHubCompensationPolicy(policy) {
  return apiCall('career-hub-admin', 'save_compensation_policy', { policy });
}

export async function activateCareerHubCompensationPolicy(policy_id) {
  return apiCall('career-hub-admin', 'activate_compensation_policy', { policy_id });
}

export async function createCareerHubExchangeRate(payload) {
  return apiCall('career-hub-admin', 'create_exchange_rate', payload);
}

export async function activateCareerHubExchangeRate(exchange_rate_id) {
  return apiCall('career-hub-admin', 'activate_exchange_rate', { exchange_rate_id });
}

export async function saveCareerHubMatchingPolicy(weights) {
  return apiCall('career-hub-admin', 'save_matching_policy', { weights });
}

export async function activateCareerHubMatchingPolicy(policy_id) {
  return apiCall('career-hub-admin', 'activate_matching_policy', { policy_id });
}

export async function saveCareerHubCatalogueItem(catalogue_key, item_id, data) {
  return apiCall('career-hub-admin', 'save_catalogue_item', { catalogue_key, item_id, data });
}


export async function getCareerHubAdminEmployerDocument(document_id) {
  return getRequest('career-hub-admin', 'review_employer_document', { document_id });
}

export async function getCareerHubAdminCandidateDocument(document_id) {
  return getRequest('career-hub-admin', 'review_document', { document_id });
}


export async function getCareerHubCandidateReviewQueue(status = 'submitted') {
  return getRequest('career-hub-admin', 'review_queue', { status });
}

export async function getCareerHubCandidateReviewDetail(user_id) {
  return getRequest('career-hub-admin', 'review_detail', { user_id });
}

export async function reviewCareerHubCandidateProfile(payload) {
  return apiCall('career-hub-admin', 'review_profile', payload);
}

export async function verifyCareerHubCandidatePortfolioRecord(payload) {
  return apiCall('career-hub-admin', 'verify_portfolio_record', payload);
}

export async function getCareerHubEmployerOpportunityDraft(opportunity_id) {
  return getRequest('career-hub-opportunities', 'employer_detail', { opportunity_id });
}


export async function getPlatformEntryOptions() {
  return getRequest('onboarding', 'entry_options');
}

export async function getPlatformServiceOptions() {
  return getRequest('onboarding', 'service_options');
}

export async function getPlatformLearningOptions(level_id = null, group_id = null) {
  return getRequest('onboarding', 'learning_options', { level_id, group_id });
}

export async function selectPlatformLearningPath(payload) {
  return apiCall('onboarding', 'select_learning_path', payload, 'POST');
}

export async function selectPlatformRegistrationJourney(journey, params = {}) {
  return apiCall('onboarding', 'select_registration_journey', { journey, ...params }, 'POST');
}

export async function getPlatformRegistrationContext(journey, params = {}) {
  return getRequest('onboarding', 'registration_context', { journey, ...params });
}
