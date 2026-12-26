-- ============================================================================
-- مجلة المساحة | ALMASAHA
-- Migration 003: سياسات Row Level Security (RLS) على جميع الجداول الـ 28
-- مبدأ الأمان: أقل صلاحية ممكنة (Least Privilege)
-- ============================================================================

do $$
declare
  tbl text;
begin
  foreach tbl in array array[
    'profiles', 'user_roles', 'categories', 'authors', 'articles',
    'article_blocks', 'tags', 'article_tags', 'submissions', 'editorial_reviews',
    'comments', 'comment_reports', 'article_reactions', 'bookmarks',
    'reading_lists', 'reading_list_items', 'author_follows',
    'podcast_shows', 'podcast_episodes', 'podcast_follows', 'saved_episodes',
    'media', 'videos', 'notifications', 'newsletter_subscribers',
    'article_views', 'site_settings', 'audit_logs'
  ] loop
    execute format('alter table public.%I enable row level security;', tbl);
  end loop;
end $$;

-- 1. profiles
create policy "Public can view non-banned profiles"
  on public.profiles for select using (is_banned = false or auth.uid() = id or public.is_admin());
create policy "Users can update own profile fields"
  on public.profiles for update using (auth.uid() = id)
  with check (auth.uid() = id and is_banned = false and is_restricted = false);
create policy "Admins can update any profile"
  on public.profiles for update using (public.is_admin()) with check (public.is_admin());

-- 2. user_roles (صارم: المؤسس وحده يغيّر الأدوار؛ يمنع الترقية الذاتية كلياً)
create policy "Users can read own role and admins read all"
  on public.user_roles for select using (auth.uid() = user_id or public.is_admin());
create policy "Only founder can insert roles"
  on public.user_roles for insert with check (public.is_founder());
create policy "Only founder can update roles"
  on public.user_roles for update using (public.is_founder()) with check (public.is_founder());
create policy "Only founder can delete roles"
  on public.user_roles for delete using (public.is_founder());

-- 3. categories
create policy "Anyone can read active categories"
  on public.categories for select using (is_active = true or public.is_staff());
create policy "Admins manage categories"
  on public.categories for all using (public.is_admin()) with check (public.is_admin());

-- 4. authors
create policy "Anyone can view authors"
  on public.authors for select using (true);
create policy "Admins manage authors"
  on public.authors for all using (public.is_admin()) with check (public.is_admin());
create policy "Linked author can update own bio"
  on public.authors for update using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- 5. articles
create policy "Public can read published visible articles"
  on public.articles for select using (
    (status = 'published' and is_visible = true)
    or public.is_staff()
    or created_by = auth.uid()
  );
create policy "Staff and contributors can create drafts"
  on public.articles for insert with check (
    public.is_staff()
    or (
      public.has_role(auth.uid(), array['contributor']::public.app_role[])
      and created_by = auth.uid()
      and status in ('draft', 'in_review')
    )
  );
create policy "Staff update articles or contributors update own drafts"
  on public.articles for update using (
    public.is_admin()
    or (public.has_role(auth.uid(), array['editor']::public.app_role[]) and status <> 'archived')
    or (created_by = auth.uid() and status in ('draft', 'in_review'))
  ) with check (
    public.is_admin()
    or public.has_role(auth.uid(), array['editor']::public.app_role[])
    or (created_by = auth.uid() and status in ('draft', 'in_review'))
  );
create policy "Only admins can delete articles"
  on public.articles for delete using (public.is_admin());

-- 6. article_blocks
create policy "Read blocks of accessible articles"
  on public.article_blocks for select using (
    exists (
      select 1 from public.articles a
      where a.id = article_id
        and ((a.status = 'published' and a.is_visible = true) or public.is_staff() or a.created_by = auth.uid())
    )
  );
create policy "Manage blocks of editable articles"
  on public.article_blocks for all using (
    exists (
      select 1 from public.articles a
      where a.id = article_id
        and (public.is_staff() or (a.created_by = auth.uid() and a.status in ('draft', 'in_review')))
    )
  ) with check (
    exists (
      select 1 from public.articles a
      where a.id = article_id
        and (public.is_staff() or (a.created_by = auth.uid() and a.status in ('draft', 'in_review')))
    )
  );

-- 7. tags & 8. article_tags
create policy "Anyone can read tags" on public.tags for select using (true);
create policy "Staff manage tags" on public.tags for all using (public.is_staff()) with check (public.is_staff());
create policy "Anyone can read article_tags" on public.article_tags for select using (true);
create policy "Staff manage article_tags" on public.article_tags for all using (public.is_staff()) with check (public.is_staff());

-- 9. submissions
create policy "Anyone can submit writer application"
  on public.submissions for insert with check (status = 'pending');
create policy "Applicants view own submission, admins view all"
  on public.submissions for select using (
    public.is_admin() or (auth.uid() is not null and applicant_user_id = auth.uid())
  );
create policy "Only admins manage submissions"
  on public.submissions for update using (public.is_admin()) with check (public.is_admin());
create policy "Only admins delete submissions"
  on public.submissions for delete using (public.is_admin());

-- 10. editorial_reviews
create policy "Staff read reviews, authors read reviews of own articles"
  on public.editorial_reviews for select using (
    public.is_staff() or exists (
      select 1 from public.articles a where a.id = article_id and a.created_by = auth.uid()
    )
  );
create policy "Staff create editorial reviews"
  on public.editorial_reviews for insert with check (public.is_staff() and reviewer_id = auth.uid());

-- 11. comments
create policy "Read visible comments on published articles"
  on public.comments for select using (
    (is_hidden = false and exists (
      select 1 from public.articles a where a.id = article_id and a.status = 'published' and a.is_visible = true
    ))
    or public.is_staff()
    or user_id = auth.uid()
  );
create policy "Authenticated active members can comment"
  on public.comments for insert with check (
    auth.uid() = user_id
    and public.is_user_active(auth.uid())
    and exists (
      select 1 from public.articles a
      where a.id = article_id and a.status = 'published' and a.allow_comments = true
    )
  );
create policy "Users update own comment or staff moderate"
  on public.comments for update using (auth.uid() = user_id or public.is_staff())
  with check (auth.uid() = user_id or public.is_staff());
create policy "Users delete own comment or staff delete"
  on public.comments for delete using (auth.uid() = user_id or public.is_staff());

-- 12. comment_reports
create policy "Members create reports"
  on public.comment_reports for insert with check (auth.uid() = reporter_id);
create policy "Admins manage reports"
  on public.comment_reports for select using (public.is_staff() or reporter_id = auth.uid());
create policy "Admins update reports"
  on public.comment_reports for update using (public.is_staff()) with check (public.is_staff());

-- 13. article_reactions
create policy "Anyone can read article reactions"
  on public.article_reactions for select using (true);
create policy "Authenticated users add own reaction"
  on public.article_reactions for insert with check (auth.uid() = user_id);
create policy "Users update own reaction"
  on public.article_reactions for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "Users delete own reaction"
  on public.article_reactions for delete using (auth.uid() = user_id);

-- 14. bookmarks (خاصة تماماً بصاحب الحساب)
create policy "Users manage own bookmarks"
  on public.bookmarks for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- 15. reading_lists (خاصة تماماً)
create policy "Users manage own reading lists"
  on public.reading_lists for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- 16. reading_list_items
create policy "Users manage own reading list items"
  on public.reading_list_items for all using (
    exists (select 1 from public.reading_lists rl where rl.id = list_id and rl.user_id = auth.uid())
  ) with check (
    exists (select 1 from public.reading_lists rl where rl.id = list_id and rl.user_id = auth.uid())
  );

-- 17. author_follows
create policy "Anyone can count author follows"
  on public.author_follows for select using (true);
create policy "Users manage own author follows"
  on public.author_follows for insert with check (auth.uid() = user_id);
create policy "Users delete own author follows"
  on public.author_follows for delete using (auth.uid() = user_id);

-- 18. podcast_shows & 19. podcast_episodes
create policy "Anyone can view active podcast shows"
  on public.podcast_shows for select using (is_active = true or public.is_staff());
create policy "Staff manage podcast shows"
  on public.podcast_shows for all using (public.is_staff()) with check (public.is_staff());
create policy "Anyone can view published episodes"
  on public.podcast_episodes for select using (is_published = true or public.is_staff());
create policy "Staff manage podcast episodes"
  on public.podcast_episodes for all using (public.is_staff()) with check (public.is_staff());

-- 20. podcast_follows & 21. saved_episodes
create policy "Users manage own podcast follows"
  on public.podcast_follows for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "Users manage own saved episodes"
  on public.saved_episodes for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- 22. media
create policy "Anyone can view media metadata"
  on public.media for select using (true);
create policy "Staff and contributors upload media metadata"
  on public.media for insert with check (
    public.is_staff() or (public.has_role(auth.uid(), array['contributor']::public.app_role[]) and uploaded_by = auth.uid())
  );
create policy "Admins delete media metadata"
  on public.media for delete using (public.is_admin() or uploaded_by = auth.uid());

-- 23. videos
create policy "Anyone can view published videos"
  on public.videos for select using (is_published = true or public.is_staff());
create policy "Staff manage videos"
  on public.videos for all using (public.is_staff()) with check (public.is_staff());

-- 24. notifications (خاصة تماماً)
create policy "Users read own notifications"
  on public.notifications for select using (auth.uid() = user_id);
create policy "Users update own notifications"
  on public.notifications for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "Users delete own notifications"
  on public.notifications for delete using (auth.uid() = user_id);
create policy "Admins send editorial notices"
  on public.notifications for insert with check (public.is_admin());

-- 25. newsletter_subscribers
create policy "Anyone can subscribe to newsletter"
  on public.newsletter_subscribers for insert with check (status = 'active');
create policy "Only admins read newsletter subscribers"
  on public.newsletter_subscribers for select using (public.is_admin());
create policy "Only admins manage newsletter subscribers"
  on public.newsletter_subscribers for update using (public.is_admin()) with check (public.is_admin());
create policy "Only admins delete newsletter subscribers"
  on public.newsletter_subscribers for delete using (public.is_admin());

-- 26. article_views
create policy "Only admins read detailed article views"
  on public.article_views for select using (public.is_admin());
create policy "Insert via RPC allowed"
  on public.article_views for insert with check (true);

-- 27. site_settings
create policy "Anyone can read site settings"
  on public.site_settings for select using (true);
create policy "Only admins update site settings"
  on public.site_settings for all using (public.is_admin()) with check (public.is_admin());

-- 28. audit_logs (للمؤسس ورئيس التحرير فقط)
create policy "Admins read audit logs"
  on public.audit_logs for select using (public.is_admin());
create policy "Staff insert audit logs"
  on public.audit_logs for insert with check (public.is_staff() and actor_id = auth.uid());
