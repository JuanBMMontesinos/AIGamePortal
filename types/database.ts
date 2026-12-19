export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export interface GameMetadata {
  game_name?: string;
  platforms?: string[];
  metacritic_score?: number | null;
  release_date?: string | null;
  developer?: string | null;
  publisher?: string | null;
  genre?: string | null;
}

export interface Category {
  id: string;
  name: string;
  slug: string;
  created_at: string;
}

export interface Source {
  id: string;
  name: string;
  feed_url: string;
  website_url: string | null;
  is_active: boolean;
  created_at: string;
}

export interface Post {
  id: string;
  title: string;
  slug: string;
  tldr: string[];
  content: string;
  excerpt: string | null;
  cover_image_url: string | null;
  cover_image_alt: string | null;
  category_id: string | null;
  source_id: string | null;
  source_original_url: string;
  source_original_title: string | null;
  game_metadata: GameMetadata;
  community_sentiment: string | null;
  embedding?: number[] | string | null;
  status: "draft" | "published" | "archived";
  views_count: number;
  published_at: string;
  created_at: string;
  updated_at: string;

  // Fact-Checking & Confiabilidade (Fase 2)
  is_rumor: boolean;
  reliability_score: number;
  rumor_warning: string | null;

  // Hubs de Jogos Permanentes (Fase 4)
  game_hub_id?: string | null;

  // Joined relations
  categories?: Category | null;
  sources?: Source | null;
  game_hubs?: GameHub | null;
}

export interface GameHub {
  id: string;
  name: string;
  slug: string;
  aliases: string[];
  developer: string;
  publisher: string;
  release_date: string;
  platforms: string[];
  metacritic_score: number | null;
  cover_image_url: string;
  banner_image_url: string;
  synopsis: string;
  created_at: string;
  updated_at?: string;
}

export type AffiliateCategory = "Hardware" | "Console" | "PC" | "Jogo" | "Acessórios";

export interface AffiliateProduct {
  id: string;
  title: string;
  category: AffiliateCategory | string;
  keywords: string[];
  store_name: string;
  affiliate_url: string;
  image_url: string;
  price_estimate: number | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface AffiliateClick {
  id: string;
  product_id: string;
  post_id: string | null;
  referrer: string | null;
  user_agent: string | null;
  clicked_at: string;
}

export type NewsletterSubscriberStatus = "pending" | "confirmed" | "unsubscribed";

export interface NewsletterSubscriber {
  id: string;
  email: string;
  is_active: boolean;
  subscribed_at: string;
  unsubscribed_at: string | null;
  status?: NewsletterSubscriberStatus;
  confirmed_at?: string | null;
  confirmation_sent_at?: string | null;
}

export interface NewsletterSettings {
  id: string;
  is_enabled: boolean;
  disabled_reason: string | null;
  sender_name: string;
  sender_email: string;
  test_recipient_email?: string | null;
  last_dispatched_at: string | null;
  last_dispatch_status: "idle" | "success" | "failed" | "skipped" | string;
  last_dispatch_log: string | null;
  created_at: string;
  updated_at: string;
}

export interface FreeGameHistory {
  id: string;
  deal_id: string;
  title: string;
  platform: string | null;
  worth: string | null;
  giveaway_url: string | null;
  image_url: string | null;
  expires_at: string | null;
  posted_at: string;
  created_at: string;
}

export interface DiscordSettings {
  id: string;
  is_deals_enabled: boolean;
  is_news_enabled: boolean;
  deals_disabled_reason: string | null;
  news_disabled_reason: string | null;
  invite_url?: string | null;
  deals_webhook_url?: string | null;
  news_webhook_url?: string | null;
  last_deals_dispatched_at: string | null;
  last_deals_dispatch_status: "idle" | "success" | "failed" | "skipped" | string;
  last_deals_dispatch_log: string | null;
  last_news_dispatched_at: string | null;
  last_news_dispatch_status: "idle" | "success" | "failed" | "skipped" | string;
  last_news_dispatch_log: string | null;
  created_at: string;
  updated_at: string;
}

export type TwitterPriorityMode = "all" | "official_only" | "high_impact";

export interface SocialSettings {
  id: string;
  is_twitter_enabled: boolean;
  is_telegram_enabled: boolean;
  is_instagram_enabled: boolean;
  is_facebook_enabled: boolean;
  is_reddit_enabled: boolean;
  twitter_disabled_reason: string | null;
  telegram_disabled_reason: string | null;
  instagram_disabled_reason: string | null;
  facebook_disabled_reason: string | null;
  reddit_disabled_reason: string | null;
  reddit_target_subreddit: string | null;
  twitter_priority_mode: TwitterPriorityMode;
  twitter_min_reliability: number;
  twitter_allow_rumors: boolean;
  twitter_allowed_categories: string[];
  twitter_daily_limit: number;
  twitter_daily_count: number;
  twitter_daily_count_date: string | null;
  twitter_auto_pause_enabled: boolean;
  twitter_include_url: boolean;
  last_twitter_dispatched_at: string | null;
  last_twitter_dispatch_status: "idle" | "success" | "failed" | "skipped" | string;
  last_twitter_dispatch_log: string | null;
  last_telegram_dispatched_at: string | null;
  last_telegram_dispatch_status: "idle" | "success" | "failed" | "skipped" | string;
  last_telegram_dispatch_log: string | null;
  last_instagram_dispatched_at: string | null;
  last_instagram_dispatch_status: "idle" | "success" | "failed" | "skipped" | string;
  last_instagram_dispatch_log: string | null;
  last_facebook_dispatched_at: string | null;
  last_facebook_dispatch_status: "idle" | "success" | "failed" | "skipped" | string;
  last_facebook_dispatch_log: string | null;
  last_reddit_dispatched_at: string | null;
  last_reddit_dispatch_status: "idle" | "success" | "failed" | "skipped" | string;
  last_reddit_dispatch_log: string | null;
  created_at: string;
  updated_at: string;
}

export interface PodcastScriptTurn {
  speaker: string;
  style: string;
  text: string;
}

export interface PodcastScriptBlock {
  id: string;
  heading: string;
  post_slug?: string | null;
  turns: PodcastScriptTurn[];
}

export type PodcastPublishMode = "published" | "draft";
export type PodcastEpisodeStatus = "draft" | "published" | "archived";

export interface PodcastSettings {
  id: string;
  is_enabled: boolean;
  disabled_reason: string | null;
  publish_mode: PodcastPublishMode;
  auto_post_socials: boolean;
  show_title: string;
  show_description: string;
  show_author: string;
  owner_name: string;
  owner_email: string;
  cover_image_url: string | null;
  spotify_show_url: string | null;
  host_a_name: string;
  host_a_voice: string;
  host_b_name: string;
  host_b_voice: string;
  max_articles: number;
  min_articles: number;
  target_duration_minutes: number;
  last_generated_at: string | null;
  last_generation_status: "idle" | "success" | "failed" | "skipped" | string;
  last_generation_log: string | null;
  created_at: string;
  updated_at: string;
}

export interface PodcastEpisode {
  id: string;
  episode_number: number;
  edition_date: string;
  title: string;
  slug: string;
  summary: string;
  show_notes_markdown: string;
  script_json: PodcastScriptBlock[] | Json;
  source_post_ids: string[];
  audio_url: string;
  audio_object_key: string;
  audio_size_bytes: number;
  duration_seconds: number;
  cover_image_url: string | null;
  spotify_episode_url: string | null;
  status: PodcastEpisodeStatus;
  published_at: string | null;
  tts_model: string | null;
  script_model: string | null;
  plays_count: number;
  created_at: string;
  updated_at: string;
}

// ============================================================================
// SISTEMA CENTRALIZADO DE LOGS & AUDITORIA DE IA (FASE 1)
// ============================================================================

export type LogService =
  | "ai_writer"
  | "ai_embedding"
  | "ai_hub"
  | "podcast_pipeline"
  | "podcast_storage"
  | "social_x"
  | "social_telegram"
  | "social_discord"
  | "social_instagram"
  | "social_facebook"
  | "social_reddit"
  | "rss_scraper"
  | "game_enricher"
  | "affiliate_sync"
  | "newsletter"
  | "database"
  | "system"
  | (string & {});

export type LogLevel = "info" | "warn" | "error" | "critical";

export type LogStatus = "success" | "failed" | "skipped" | "aborted" | "retry_exhausted";

export type FailureReasonCode =
  | "GEMINI_QUOTA_EXCEEDED"
  | "GEMINI_SAFETY_BLOCK"
  | "GEMINI_FALLBACK_EXHAUSTED"
  | "GEMINI_GENERATION_FAILED"
  | "EMBEDDING_ALL_MODELS_FAILED"
  | "JSON_SCHEMA_INVALID"
  | "CONTENT_TOO_SHORT"
  | "RSS_FEED_UNREACHABLE"
  | "TWITTER_CREDITS_DEPLETED"
  | "TWITTER_UNAUTHORIZED_401"
  | "TWITTER_FORBIDDEN_403"
  | "TWITTER_RATE_LIMITED"
  | "TWITTER_NOT_CONFIGURED"
  | "TELEGRAM_PARSE_ERROR"
  | "TELEGRAM_TIMEOUT_ERROR"
  | "TELEGRAM_BLOCKED_ERROR"
  | "TELEGRAM_NOT_CONFIGURED"
  | "DISCORD_WEBHOOK_ERROR"
  | "DISCORD_BAD_REQUEST_400"
  | "DISCORD_NOT_FOUND_404"
  | "DISCORD_RATE_LIMITED"
  | "INSTAGRAM_API_ERROR"
  | "INSTAGRAM_NOT_CONFIGURED"
  | "INSTAGRAM_AUTH_EXPIRED"
  | "INSTAGRAM_RATE_LIMITED"
  | "INSTAGRAM_MEDIA_ERROR"
  | "FACEBOOK_API_ERROR"
  | "FACEBOOK_NOT_CONFIGURED"
  | "FACEBOOK_AUTH_EXPIRED"
  | "FACEBOOK_RATE_LIMITED"
  | "REDDIT_API_ERROR"
  | "REDDIT_NOT_CONFIGURED"
  | "REDDIT_AUTH_ERROR"
  | "REDDIT_RATE_LIMITED"
  | "REDDIT_FORBIDDEN_ERROR"
  | "GAMERPOWER_API_ERROR"
  | "RESEND_BATCH_ERROR"
  | "RESEND_KEY_MISSING"
  | "UNSUBSCRIBE_SECRET_MISSING"
  | "UNSUBSCRIBE_INVALID_TOKEN"
  | "UNSUBSCRIBE_CSRF_BLOCKED"
  | "SUBSCRIBE_BLOCKED_DOMAIN"
  | "SUBSCRIBE_CONFIRM_INVALID_TOKEN"
  | "SUBSCRIBE_CONFIRM_EXPIRED"
  | "SUBSCRIBE_CONFIRM_CSRF_BLOCKED"
  | "DATABASE_UNAVAILABLE"
  | "PGVECTOR_RPC_ERROR"
  | "DATABASE_INSERT_ERROR"
  | "HUB_SUGGESTION_FAILED"
  | "PODCAST_R2_NOT_CONFIGURED"
  | "PODCAST_R2_UPLOAD_ERROR"
  | "PODCAST_TTS_ERROR"
  | "PODCAST_FFMPEG_ERROR"
  | "PODCAST_SCRIPT_INVALID"
  | "PODCAST_INSUFFICIENT_ARTICLES"
  | (string & {});

export interface AISystemLog {
  id: string;
  created_at: string;
  service: LogService;
  action: string;
  level: LogLevel;
  status: LogStatus;
  task_completed: boolean;
  failure_reason_code: FailureReasonCode | null;
  message: string;
  error_details: string | null;
  metadata: Record<string, any>;
  is_retryable: boolean;
  repeat_count: number;
  resolved_at: string | null;
  resolved_by: string | null;
}

export interface LogKPIs {
  total_logs: number;
  total_failures: number;
  failure_rate_percentage: number;
  incomplete_tasks: number;
  critical_errors: number;
  top_failure_reasons: { reason: FailureReasonCode; count: number }[];
  services_health: { service: LogService; success_count: number; failure_count: number }[];
}

export interface LogFilterParams {
  service?: LogService;
  level?: LogLevel;
  status?: LogStatus;
  task_completed?: boolean;
  failure_reason_code?: FailureReasonCode;
  startDate?: string;
  endDate?: string;
  search?: string;
  limit?: number;
  offset?: number;
}

export type GeminiApiKeyDbStatus =
  | "healthy"
  | "cooling_down"
  | "exhausted_daily"
  | "disabled"
  | "invalid";

export interface GeminiApiKeyRow {
  id: string;
  label: string;
  api_key: string;
  is_active: boolean;
  priority: number;
  status: GeminiApiKeyDbStatus;
  cooldown_until: string | null;
  daily_requests_count: number;
  total_requests: number;
  total_successes: number;
  total_errors: number;
  last_used_at: string | null;
  last_error_message: string | null;
  last_error_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface GeminiApiKeyAdminView {
  id: string;
  label: string;
  masked_key: string;
  is_active: boolean;
  priority: number;
  status: GeminiApiKeyDbStatus;
  cooldown_until: string | null;
  daily_requests_count: number;
  total_requests: number;
  total_successes: number;
  total_errors: number;
  last_used_at: string | null;
  last_error_message: string | null;
  last_error_at: string | null;
  has_key?: boolean;
  created_at: string;
  updated_at: string;
}

export interface Database {
  public: {
    Tables: {
      gemini_api_keys: {
        Row: GeminiApiKeyRow;
        Insert: {
          id?: string;
          label: string;
          api_key: string;
          is_active?: boolean;
          priority?: number;
          status?: GeminiApiKeyDbStatus;
          cooldown_until?: string | null;
          daily_requests_count?: number;
          total_requests?: number;
          total_successes?: number;
          total_errors?: number;
          last_used_at?: string | null;
          last_error_message?: string | null;
          last_error_at?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          label?: string;
          api_key?: string;
          is_active?: boolean;
          priority?: number;
          status?: GeminiApiKeyDbStatus;
          cooldown_until?: string | null;
          daily_requests_count?: number;
          total_requests?: number;
          total_successes?: number;
          total_errors?: number;
          last_used_at?: string | null;
          last_error_message?: string | null;
          last_error_at?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      ai_system_logs: {
        Row: AISystemLog;
        Insert: {
          id?: string;
          created_at?: string;
          service: LogService;
          action: string;
          level: LogLevel;
          status: LogStatus;
          task_completed?: boolean;
          failure_reason_code?: FailureReasonCode | null;
          message: string;
          error_details?: string | null;
          metadata?: Record<string, any> | Json;
          is_retryable?: boolean;
          repeat_count?: number;
          resolved_at?: string | null;
          resolved_by?: string | null;
        };
        Update: {
          id?: string;
          created_at?: string;
          service?: LogService;
          action?: string;
          level?: LogLevel;
          status?: LogStatus;
          task_completed?: boolean;
          failure_reason_code?: FailureReasonCode | null;
          message?: string;
          error_details?: string | null;
          metadata?: Record<string, any> | Json;
          is_retryable?: boolean;
          repeat_count?: number;
          resolved_at?: string | null;
          resolved_by?: string | null;
        };
        Relationships: [];
      };
      newsletter_settings: {
        Row: NewsletterSettings;
        Insert: {
          id?: string;
          is_enabled?: boolean;
          disabled_reason?: string | null;
          sender_name?: string;
          sender_email?: string;
          test_recipient_email?: string | null;
          last_dispatched_at?: string | null;
          last_dispatch_status?: string;
          last_dispatch_log?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          is_enabled?: boolean;
          disabled_reason?: string | null;
          sender_name?: string;
          sender_email?: string;
          test_recipient_email?: string | null;
          last_dispatched_at?: string | null;
          last_dispatch_status?: string;
          last_dispatch_log?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      newsletter_subscribers: {
        Row: NewsletterSubscriber;
        Insert: {
          id?: string;
          email: string;
          is_active?: boolean;
          subscribed_at?: string;
          unsubscribed_at?: string | null;
          status?: NewsletterSubscriberStatus;
          confirmed_at?: string | null;
          confirmation_sent_at?: string | null;
        };
        Update: {
          id?: string;
          email?: string;
          is_active?: boolean;
          subscribed_at?: string;
          unsubscribed_at?: string | null;
          status?: NewsletterSubscriberStatus;
          confirmed_at?: string | null;
          confirmation_sent_at?: string | null;
        };
        Relationships: [];
      };
      categories: {
        Row: Category;
        Insert: Omit<Category, "id" | "created_at"> & { id?: string; created_at?: string };
        Update: Partial<Category>;
        Relationships: [];
      };
      sources: {
        Row: Source;
        Insert: Omit<Source, "id" | "created_at"> & { id?: string; created_at?: string };
        Update: Partial<Source>;
        Relationships: [];
      };
      game_hubs: {
        Row: GameHub;
        Insert: Omit<GameHub, "id" | "created_at" | "updated_at"> & {
          id?: string;
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<GameHub>;
        Relationships: [];
      };
      posts: {
        Row: Post;
        Insert: Omit<Post, "id" | "created_at" | "updated_at"> & {
          id?: string;
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<Post>;
        Relationships: [
          {
            foreignKeyName: "posts_game_hub_id_fkey";
            columns: ["game_hub_id"];
            isOneToOne: false;
            referencedRelation: "game_hubs";
            referencedColumns: ["id"];
          }
        ];
      };
      affiliate_products: {
        Row: AffiliateProduct;
        Insert: {
          id?: string;
          title: string;
          category: string;
          keywords?: string[];
          store_name: string;
          affiliate_url: string;
          image_url: string;
          price_estimate?: number | null;
          is_active?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          title?: string;
          category?: string;
          keywords?: string[];
          store_name?: string;
          affiliate_url?: string;
          image_url?: string;
          price_estimate?: number | null;
          is_active?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      affiliate_clicks: {
        Row: AffiliateClick;
        Insert: {
          id?: string;
          product_id: string;
          post_id?: string | null;
          referrer?: string | null;
          user_agent?: string | null;
          clicked_at?: string;
        };
        Update: {
          id?: string;
          product_id?: string;
          post_id?: string | null;
          referrer?: string | null;
          user_agent?: string | null;
          clicked_at?: string;
        };
        Relationships: [];
      };
      free_games_history: {
        Row: FreeGameHistory;
        Insert: {
          id?: string;
          deal_id: string;
          title: string;
          platform?: string | null;
          worth?: string | null;
          giveaway_url?: string | null;
          image_url?: string | null;
          expires_at?: string | null;
          posted_at?: string;
          created_at?: string;
        };
        Update: {
          id?: string;
          deal_id?: string;
          title?: string;
          platform?: string | null;
          worth?: string | null;
          giveaway_url?: string | null;
          image_url?: string | null;
          expires_at?: string | null;
          posted_at?: string;
          created_at?: string;
        };
        Relationships: [];
      };
      discord_settings: {
        Row: DiscordSettings;
        Insert: {
          id?: string;
          is_deals_enabled?: boolean;
          is_news_enabled?: boolean;
          deals_disabled_reason?: string | null;
          news_disabled_reason?: string | null;
          invite_url?: string | null;
          deals_webhook_url?: string | null;
          news_webhook_url?: string | null;
          last_deals_dispatched_at?: string | null;
          last_deals_dispatch_status?: string;
          last_deals_dispatch_log?: string | null;
          last_news_dispatched_at?: string | null;
          last_news_dispatch_status?: string;
          last_news_dispatch_log?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          is_deals_enabled?: boolean;
          is_news_enabled?: boolean;
          deals_disabled_reason?: string | null;
          news_disabled_reason?: string | null;
          invite_url?: string | null;
          deals_webhook_url?: string | null;
          news_webhook_url?: string | null;
          last_deals_dispatched_at?: string | null;
          last_deals_dispatch_status?: string;
          last_deals_dispatch_log?: string | null;
          last_news_dispatched_at?: string | null;
          last_news_dispatch_status?: string;
          last_news_dispatch_log?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      social_settings: {
        Row: SocialSettings;
        Insert: {
          id?: string;
          is_twitter_enabled?: boolean;
          is_telegram_enabled?: boolean;
          is_instagram_enabled?: boolean;
          is_facebook_enabled?: boolean;
          is_reddit_enabled?: boolean;
          twitter_disabled_reason?: string | null;
          telegram_disabled_reason?: string | null;
          instagram_disabled_reason?: string | null;
          facebook_disabled_reason?: string | null;
          reddit_disabled_reason?: string | null;
          reddit_target_subreddit?: string | null;
          twitter_priority_mode?: TwitterPriorityMode;
          twitter_min_reliability?: number;
          twitter_allow_rumors?: boolean;
          twitter_allowed_categories?: string[];
          twitter_daily_limit?: number;
          twitter_daily_count?: number;
          twitter_daily_count_date?: string | null;
          twitter_auto_pause_enabled?: boolean;
          twitter_include_url?: boolean;
          last_twitter_dispatched_at?: string | null;
          last_twitter_dispatch_status?: string;
          last_twitter_dispatch_log?: string | null;
          last_telegram_dispatched_at?: string | null;
          last_telegram_dispatch_status?: string;
          last_telegram_dispatch_log?: string | null;
          last_instagram_dispatched_at?: string | null;
          last_instagram_dispatch_status?: string;
          last_instagram_dispatch_log?: string | null;
          last_facebook_dispatched_at?: string | null;
          last_facebook_dispatch_status?: string;
          last_facebook_dispatch_log?: string | null;
          last_reddit_dispatched_at?: string | null;
          last_reddit_dispatch_status?: string;
          last_reddit_dispatch_log?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          is_twitter_enabled?: boolean;
          is_telegram_enabled?: boolean;
          is_instagram_enabled?: boolean;
          is_facebook_enabled?: boolean;
          is_reddit_enabled?: boolean;
          twitter_disabled_reason?: string | null;
          telegram_disabled_reason?: string | null;
          instagram_disabled_reason?: string | null;
          facebook_disabled_reason?: string | null;
          reddit_disabled_reason?: string | null;
          reddit_target_subreddit?: string | null;
          twitter_priority_mode?: TwitterPriorityMode;
          twitter_min_reliability?: number;
          twitter_allow_rumors?: boolean;
          twitter_allowed_categories?: string[];
          twitter_daily_limit?: number;
          twitter_daily_count?: number;
          twitter_daily_count_date?: string | null;
          twitter_auto_pause_enabled?: boolean;
          twitter_include_url?: boolean;
          last_twitter_dispatched_at?: string | null;
          last_twitter_dispatch_status?: string;
          last_twitter_dispatch_log?: string | null;
          last_telegram_dispatched_at?: string | null;
          last_telegram_dispatch_status?: string;
          last_telegram_dispatch_log?: string | null;
          last_instagram_dispatched_at?: string | null;
          last_instagram_dispatch_status?: string;
          last_instagram_dispatch_log?: string | null;
          last_facebook_dispatched_at?: string | null;
          last_facebook_dispatch_status?: string;
          last_facebook_dispatch_log?: string | null;
          last_reddit_dispatched_at?: string | null;
          last_reddit_dispatch_status?: string;
          last_reddit_dispatch_log?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      podcast_settings: {
        Row: PodcastSettings;
        Insert: {
          id?: string;
          is_enabled?: boolean;
          disabled_reason?: string | null;
          publish_mode?: PodcastPublishMode;
          auto_post_socials?: boolean;
          show_title?: string;
          show_description?: string;
          show_author?: string;
          owner_name?: string;
          owner_email?: string;
          cover_image_url?: string | null;
          spotify_show_url?: string | null;
          host_a_name?: string;
          host_a_voice?: string;
          host_b_name?: string;
          host_b_voice?: string;
          max_articles?: number;
          min_articles?: number;
          target_duration_minutes?: number;
          last_generated_at?: string | null;
          last_generation_status?: string;
          last_generation_log?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<PodcastSettings>;
        Relationships: [];
      };
      podcast_episodes: {
        Row: PodcastEpisode;
        Insert: {
          id?: string;
          episode_number: number;
          edition_date: string;
          title: string;
          slug: string;
          summary: string;
          show_notes_markdown: string;
          script_json?: PodcastScriptBlock[] | Json;
          source_post_ids?: string[];
          audio_url: string;
          audio_object_key: string;
          audio_size_bytes: number;
          duration_seconds: number;
          cover_image_url?: string | null;
          spotify_episode_url?: string | null;
          status?: PodcastEpisodeStatus;
          published_at?: string | null;
          tts_model?: string | null;
          script_model?: string | null;
          plays_count?: number;
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<PodcastEpisode>;
        Relationships: [];
      };
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      get_discord_public_invite: {
        Args: Record<PropertyKey, never>;
        Returns: {
          invite_url: string | null;
        }[];
      };
      match_recent_articles: {
        Args: {
          query_embedding: number[] | string;
          match_threshold?: number;
          hours_limit?: number;
        };
        Returns: {
          id: string;
          title: string;
          slug: string;
          similarity: number;
          published_at: string;
          source_original_url: string;
        }[];
      };
      purge_old_system_logs: {
        Args: {
          days_to_keep?: number;
        };
        Returns: number;
      };
    };
    Enums: {
      [_ in never]: never;
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
}

