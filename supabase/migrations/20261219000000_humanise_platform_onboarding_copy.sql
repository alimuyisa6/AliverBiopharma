update public.platform_entry_options
set
  title = case option_key
    when 'browse' then 'Explore Aliver'
    when 'learn' then 'Find learning resources'
    when 'candidate' then 'Find scientific work'
    when 'employer' then 'Hire scientific professionals'
    when 'service_provider' then 'Offer your services'
    else title
  end,
  description = case option_key
    when 'browse' then 'Explore learning resources, services and opportunities. You can look around without creating an account.'
    when 'learn' then 'Choose your programme and what you want to study. We will take you to the learning resources for your course.'
    when 'candidate' then 'Create a professional profile and explore opportunities related to your qualifications, experience and skills.'
    when 'employer' then 'Tell us about your organisation and the roles you need to fill. Once verified, you can connect with suitable scientific professionals.'
    when 'service_provider' then 'Teach, offer one-to-one tutoring or promote relevant products and services to Aliver communities.'
    else description
  end,
  action_label = case option_key
    when 'browse' then 'Start exploring'
    when 'learn' then 'Choose what to study'
    when 'candidate' then 'Explore career opportunities'
    when 'employer' then 'Register your organisation'
    when 'service_provider' then 'Choose a service'
    else action_label
  end,
  updated_at = now()
where option_key in ('browse', 'learn', 'candidate', 'employer', 'service_provider');

update public.platform_service_options
set
  title = case option_key
    when 'teach' then 'Teach with Aliver'
    when 'tutor_marketplace' then 'Offer one-to-one tutoring'
    when 'advertising' then 'Advertise with Aliver'
    else title
  end,
  description = case option_key
    when 'teach' then 'Teach learners through Aliver. Tell us about your subject knowledge and teaching experience when you apply.'
    when 'tutor_marketplace' then 'Offer individual learning support. Create a profile, list the subjects you teach and connect with learners who need help.'
    when 'advertising' then 'Reach relevant learners, professionals and organisations by promoting products or services that fit Aliver communities.'
    else description
  end,
  action_label = case option_key
    when 'teach' then 'Apply to teach'
    when 'tutor_marketplace' then 'Become a tutor'
    when 'advertising' then 'Explore advertising'
    else action_label
  end,
  updated_at = now()
where option_key in ('teach', 'tutor_marketplace', 'advertising');
