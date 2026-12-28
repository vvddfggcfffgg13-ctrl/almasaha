import type { ArticleBlock, ArticleSourceItem, ContentKind } from '../../types/database';

export interface EditorialDraftSeed {
  slug: string;
  title: string;
  subtitle: string;
  excerpt: string;
  category_slug: string;
  kind: Exclude<ContentKind, 'poem'>;
  cover_image_url: string;
  cover_caption: string;
  cover_license: string;
  seo_title: string;
  seo_description: string;
  keywords: string[];
  prepared_at: string;
  blocks: Array<Omit<ArticleBlock, 'id' | 'article_id' | 'block_order'>>;
  sources: Array<Omit<ArticleSourceItem, 'id'>>;
}
