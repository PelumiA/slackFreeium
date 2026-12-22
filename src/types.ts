export interface AuthStatus {
  authRequired: boolean;
  authenticated: boolean;
  workspaceName: string;
}

export interface Channel {
  id: string;
  name: string;
  topic: string;
  purpose: string;
  isPrivate: boolean;
  isArchived: boolean;
  messageCount: number;
  lastMessageTs: number | null;
}

export interface User {
  id: string;
  name: string;
  displayName: string;
  realName: string;
  title: string;
  avatarUrl: string;
  isBot: boolean;
  color: string;
}

export interface FileMeta {
  id: string;
  name: string;
  title?: string;
  mimetype: string;
  size: number;
  r2_key?: string | null;
}

export interface ReactionSummary {
  emoji: string;
  count: number;
  users: string[];
}

export interface Message {
  channelId: string;
  ts: string;
  tsNum: number;
  userId: string | null;
  username: string | null;
  text: string;
  threadTs: string | null;
  subtype: string | null;
  replyCount: number;
  latestReply: string | null;
  editedTs: string | null;
  isDeleted: boolean;
  files: FileMeta[];
  attachments: SlackAttachment[];
  reactions: ReactionSummary[];
}

export interface SlackAttachment {
  title?: string;
  title_link?: string;
  text?: string;
  fallback?: string;
  pretext?: string;
  color?: string;
  service_name?: string;
}

export interface SearchResult extends Message {
  channelName: string;
}

export interface ArchiveStatus {
  databaseBytes: number;
  fileBytes: number;
  paused: string[];
  allowlist: string[];
  history: { at: number; days: number; messages: number; channels: number; errors: number }[];
  workspaceName: string;
  r2Enabled: boolean;
  slackConfigured: boolean;
  authEnabled: boolean;
  mode: string;
  lastSyncAt: number | null;
  lastEventAt: number | null;
  counts: {
    channels: number;
    messages: number;
    users: number;
    files: number;
  };
}

export interface SyncSummary {
  channelsSynced: number;
  usersSynced: number;
  messagesSynced: number;
  repliesSynced: number;
  errors: string[];
}
