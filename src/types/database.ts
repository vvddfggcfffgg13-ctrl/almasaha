import type { HomepageMediaSettings } from '../lib/homepageMediaSettings';

export type AppRole =
  | 'founder'
  | 'editor_in_chief'
  | 'editor'
  | 'contributor'
  | 'reader';

export type ArticleStatus = 'draft' | 'in_review' | 'published' | 'archived';

export type ContentKind =
  | 'article'
  | 'poem'
  | 'dialogue'
  | 'investigation'
  | 'dossier';

export type ReactionType = 'like' | 'inspiring' | 'surprising' | 'disagree';

export type ApplicationType = 'poet' | 'writer' | 'editor' | 'volunteer';

export type SubmissionStatus =
  | 'pending'
  | 'under_review'
  | 'needs_info'
  | 'approved'
  | 'rejected'
  | 'archived';

export type VolunteerRoleStatus = 'none' | 'active' | 'inactive';

export type ReportStatus = 'open' | 'reviewed' | 'resolved' | 'dismissed';

export type ReportTargetType = 'comment' | 'user' | 'article';

export type BlockType =
  | 'paragraph'
  | 'heading2'
  | 'heading3'
  | 'quote'
  | 'image'
  | 'list'
  | 'divider'
  | 'audio'
  | 'video'
  | 'poem_stanza'
  | 'callout';

export interface Profile {
  id: string;
  username: string | null;
  full_name: string;
  avatar_url: string | null;
  bio: string;
  is_restricted: boolean;
  is_banned: boolean;
  created_at: string;
  updated_at: string;
  role?: AppRole;
}

export interface Category {
  id: string;
  slug: string;
  name_ar: string;
  name_en: string;
  description: string;
  display_order: number;
  is_active: boolean;
  created_at?: string;
}

export interface Author {
  id: string;
  user_id: string | null;
  slug: string;
  display_name: string;
  title: string;
  bio: string;
  literary_biography: string;
  avatar_url: string | null;
  is_poet: boolean;
  is_editorial_board: boolean;
  is_featured: boolean;
  website_url?: string | null;
  social_links?: Record<string, string>;
  followers_count?: number;
  articles_count?: number;
  created_at?: string;
}

export interface Tag {
  id: string;
  slug: string;
  name: string;
}

export interface ArticleSourceItem {
  id: string;
  source_name: string;
  title: string;
  url: string;
  open_in_new_tab: boolean;
}

export interface ArticleBlock {
  id: string;
  article_id?: string;
  block_order: number;
  block_type: BlockType;
  content: {
    text?: string;
    caption?: string;
    url?: string;
    alt?: string;
    attribution?: string;
    items?: string[];
    ordered?: boolean;
    title?: string;
    role?: 'sources';
    sources?: ArticleSourceItem[];
  };
}

export interface Article {
  id: string;
  slug: string;
  title: string;
  subtitle: string;
  excerpt: string;
  cover_image_url: string | null;
  cover_caption?: string;
  author_id: string | null;
  created_by?: string | null;
  category_id: string | null;
  kind: ContentKind;
  poetry_type?: string | null;
  poet_id?: string | null;
  figure_id?: string | null;
  source_ref?: string | null;
  rights_status?: string | null;
  rights_note?: string | null;
  internal_source_url?: string | null;
  body_text?: string;
  status: ArticleStatus;
  is_featured: boolean;
  is_editors_pick: boolean;
  is_visible: boolean;
  is_user_submitted?: boolean;
  allow_comments: boolean;
  reading_time_minutes: number;
  published_at: string | null;
  scheduled_at?: string | null;
  views_count: number;
  seo_title?: string | null;
  seo_description?: string | null;
  created_at: string;
  updated_at?: string;
  author?: Author | null;
  category?: Category | null;
  poet?: { id: string; slug: string; full_name: string } | null;
  tags?: Tag[];
  blocks?: ArticleBlock[];
}

export interface CommentItem {
  id: string;
  article_id: string;
  user_id: string;
  parent_id: string | null;
  body: string;
  is_pinned: boolean;
  is_hidden: boolean;
  is_edited: boolean;
  created_at: string;
  updated_at?: string;
  profile?: {
    id: string;
    full_name: string;
    avatar_url: string | null;
    username: string | null;
  } | null;
  replies?: CommentItem[];
}

export interface ReactionSummary {
  counts: Record<ReactionType, number>;
  total: number;
  userReaction: ReactionType | null;
}

export interface PodcastShow {
  id: string;
  slug: string;
  title: string;
  description: string;
  host_name: string;
  cover_image_url: string | null;
  category_id: string | null;
  is_active: boolean;
  episodes_count?: number;
}

export interface PodcastEpisode {
  id: string;
  show_id: string;
  slug: string;
  title: string;
  description: string;
  audio_url: string;
  cover_image_url: string | null;
  duration_seconds: number;
  episode_number: number | null;
  published_at: string;
  is_published: boolean;
  show?: PodcastShow | null;
  /** Hydrated from ALMASAHA metadata marker in description (no DB schema change) */
  video_url?: string | null;
  /** Admin toggle: video only displays when explicitly true (default false) */
  show_video?: boolean;
  /** Hydrated selected animated player logo id (1..8) stored inside metadata marker */
  player_logo_id?: number | null;
  /** Admin toggle: allow rendering official external embed widget on detail page when supported (default true) */
  allow_official_embed?: boolean;
  /** Admin toggle: show original source attribution link to visitors (default true) */
  show_source_link?: boolean;
}

export type VideoStatus = 'draft' | 'in_review' | 'published' | 'archived';

export interface VideoSection {
  id: string;
  slug: string;
  name_ar: string;
  name_en?: string;
  description?: string;
  display_order: number;
  is_active: boolean;
  created_at?: string;
  updated_at?: string;
}

export interface HomepageVideosConfig {
  enabled: boolean;
  limit: number;
}

export interface VideoItem {
  id: string;
  slug: string;
  title: string;
  title_en?: string | null;
  description: string;
  cover_image_url: string | null;
  home_cover_url?: string | null;
  video_url: string;
  embed_provider: 'storage' | 'youtube' | 'vimeo' | 'direct' | null;
  category_id: string | null;
  video_section_id?: string | null;
  production_year?: number | null;
  duration_seconds: number;
  published_at: string;
  status?: VideoStatus;
  is_published: boolean;
  show_on_homepage?: boolean;
  is_featured_home?: boolean;
  home_sort_order?: number;
  seo_title_ar?: string | null;
  seo_title_en?: string | null;
  seo_description?: string | null;
  seo_keywords?: string | null;
  cover_alt?: string | null;
  cover_caption?: string | null;
  source_name?: string | null;
  source_url?: string | null;
  views_count: number;
  created_at?: string;
  updated_at?: string;
  category?: Category | null;
  video_section?: VideoSection | null;
}

export interface Submission {
  id: string;
  application_type?: ApplicationType;
  applicant_user_id: string | null;
  full_name: string;
  email: string;
  phone?: string;
  specialty: string;
  bio: string;
  experience?: string;
  skills?: string;
  availability?: string;
  writing_samples: string;
  portfolio_links: string;
  message_to_editors?: string;
  volunteer_ack?: boolean;
  publishing_policy_ack?: boolean;
  volunteer_role_status?: VolunteerRoleStatus;
  linked_author_id?: string | null;
  linked_poet_id?: string | null;
  application_meta?: Record<string, unknown>;
  status: SubmissionStatus;
  internal_note: string;
  reviewed_by: string | null;
  reviewed_at: string | null;
  created_at: string;
  updated_at?: string;
}

export type SubmissionEmailStatus = 'pending' | 'sent' | 'failed';

export interface SubmissionEmailLog {
  id: string;
  submission_id: string;
  recipient_email: string;
  event_type: Exclude<SubmissionStatus, 'pending'>;
  previous_status: string | null;
  new_status: Exclude<SubmissionStatus, 'pending'>;
  subject: string;
  provider: string;
  provider_message_id: string | null;
  status: SubmissionEmailStatus;
  error_message: string | null;
  editor_note: string | null;
  attempt_count: number;
  triggered_by: string | null;
  sent_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface EmailSettings {
  send_email_on_archive: boolean;
}

export type EditorialDecision = 'approved' | 'changes_requested' | 'rejected';

export interface EditorialReview {
  id: string;
  article_id: string;
  reviewer_id: string | null;
  decision: EditorialDecision;
  note: string;
  created_at: string;
}

export interface ReportItem {
  id: string;
  reporter_id: string | null;
  target_type: ReportTargetType;
  comment_id: string | null;
  reported_user_id: string | null;
  reported_article_id: string | null;
  reason: string;
  status: ReportStatus;
  admin_note: string;
  created_at: string;
}

export interface NotificationItem {
  id: string;
  user_id: string;
  type:
    | 'comment_reply'
    | 'new_comment'
    | 'article_approved'
    | 'article_rejected'
    | 'poet_application_approved'
    | 'poet_application_rejected'
    | 'profile_update'
    | 'followed_author_post'
    | 'new_follower'
    | 'follow_confirmation'
    | 'content_reaction'
    | 'mention'
    | 'admin_update'
    | 'new_published_content'
    | 'correction_suggestion'
    | 'editorial_notice'
    | 'system';
  title: string;
  body: string;
  link_url: string;
  is_read: boolean;
  created_at: string;
}

export interface MediaAsset {
  id: string;
  uploaded_by: string | null;
  bucket: string;
  storage_path: string;
  public_url: string | null;
  file_name: string;
  mime_type: string;
  size_bytes: number;
  alt_text: string;
  folder: string;
  created_at: string;
}

export interface NewsletterSubscriber {
  id: string;
  email: string;
  status: 'active' | 'unsubscribed';
  subscribed_at: string;
}

export interface AuditLog {
  id: string;
  actor_id: string | null;
  action: string;
  entity_type: string;
  entity_id: string | null;
  details: Record<string, unknown>;
  created_at: string;
}

export interface SiteSettingsMap {
  general: {
    site_name: string;
    site_name_en: string;
    tagline: string;
    identity: string;
    founder: string;
    copyright: string;
    contact_email: string;
    newsletter_enabled: boolean;
  };
  social: {
    x?: string;
    instagram?: string;
    youtube?: string;
    telegram?: string;
    facebook?: string;
  };
  seo: {
    default_title: string;
    default_description: string;
  };
  pages: {
    about_intro: string;
    about_mission: string;
    about_vision: string;
    contact_note: string;
    contact_inquiries: string;
    contact_suggestions: string;
    contact_complaints: string;
    privacy_content: string;
    terms_content: string;
    editorial_policy_content: string;
  };
  homepage_media?: HomepageMediaSettings;
  homepage_videos_config?: HomepageVideosConfig;
}

