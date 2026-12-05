/**
 * Deliverable 3.3 — Canonical Friend Graph, Privacy Access Control & Two-Way Block Service
 *
 * Enforces:
 *  - Anti-duplicate canonical ordering: userLowId < userHighId on every edge.
 *  - Two-Way Block: When A blocks B, neither A nor B can view each other's posts,
 *    send friend requests, comment, or open direct messages.
 *  - Strict post visibility evaluation for PUBLIC, FRIENDS_ONLY, and PRIVATE.
 */

export type FriendshipStatus = 'PENDING' | 'ACCEPTED' | 'DECLINED' | 'BLOCKED';
export type PostPrivacy = 'PUBLIC' | 'FRIENDS_ONLY' | 'PRIVATE';

export interface FriendshipRecord {
  userLowId: string;
  userHighId: string;
  requesterId: string;
  blockedById?: string | null;
  status: FriendshipStatus;
  updatedAt: string;
}

export interface FriendshipRepository {
  findPair(userLowId: string, userHighId: string): Promise<FriendshipRecord | null>;
  upsertPair(record: FriendshipRecord): Promise<FriendshipRecord>;
  deletePair(userLowId: string, userHighId: string): Promise<void>;
}

export function normalizeCanonicalPair(userA: string, userB: string): {
  userLowId: string;
  userHighId: string;
} {
  if (!userA || !userB || userA === userB) {
    throw new Error('INVALID_USER_PAIR: Cannot create a friendship or block edge with yourself.');
  }
  return userA < userB
    ? { userLowId: userA, userHighId: userB }
    : { userLowId: userB, userHighId: userA };
}

export class FriendshipPrivacyService {
  constructor(private readonly repo: FriendshipRepository) {}

  public async sendFriendRequest(requesterId: string, targetUserId: string): Promise<FriendshipRecord> {
    const { userLowId, userHighId } = normalizeCanonicalPair(requesterId, targetUserId);
    const existing = await this.repo.findPair(userLowId, userHighId);

    if (existing?.status === 'BLOCKED') {
      throw new Error('ACTION_FORBIDDEN_BLOCKED: Cannot send friend request across a blocked relationship.');
    }
    if (existing?.status === 'ACCEPTED') {
      return existing;
    }

    return this.repo.upsertPair({
      userLowId,
      userHighId,
      requesterId,
      blockedById: null,
      status: 'PENDING',
      updatedAt: new Date().toISOString(),
    });
  }

  public async acceptFriendRequest(accepterId: string, requesterId: string): Promise<FriendshipRecord> {
    const { userLowId, userHighId } = normalizeCanonicalPair(accepterId, requesterId);
    const existing = await this.repo.findPair(userLowId, userHighId);

    if (!existing || existing.status !== 'PENDING' || existing.requesterId === accepterId) {
      throw new Error('FRIEND_REQUEST_NOT_FOUND: No incoming pending friend request from this user.');
    }

    return this.repo.upsertPair({
      ...existing,
      status: 'ACCEPTED',
      updatedAt: new Date().toISOString(),
    });
  }

  public async declineOrUnfriend(actorId: string, otherUserId: string): Promise<void> {
    const { userLowId, userHighId } = normalizeCanonicalPair(actorId, otherUserId);
    const existing = await this.repo.findPair(userLowId, userHighId);
    if (existing && existing.status !== 'BLOCKED') {
      await this.repo.deletePair(userLowId, userHighId);
    }
  }

  public async blockUserTwoWay(blockerId: string, targetUserId: string): Promise<FriendshipRecord> {
    const { userLowId, userHighId } = normalizeCanonicalPair(blockerId, targetUserId);
    return this.repo.upsertPair({
      userLowId,
      userHighId,
      requesterId: blockerId,
      blockedById: blockerId,
      status: 'BLOCKED',
      updatedAt: new Date().toISOString(),
    });
  }

  public async isBlockedTwoWay(userA: string, userB: string): Promise<boolean> {
    if (!userA || !userB || userA === userB) return false;
    const { userLowId, userHighId } = normalizeCanonicalPair(userA, userB);
    const edge = await this.repo.findPair(userLowId, userHighId);
    return edge?.status === 'BLOCKED';
  }

  public async canViewPost(params: {
    viewerId: string | null;
    authorId: string;
    privacy: PostPrivacy;
  }): Promise<boolean> {
    const { viewerId, authorId, privacy } = params;
    if (viewerId && viewerId === authorId) return true;

    if (viewerId) {
      const { userLowId, userHighId } = normalizeCanonicalPair(viewerId, authorId);
      const edge = await this.repo.findPair(userLowId, userHighId);
      if (edge?.status === 'BLOCKED') return false;
      if (privacy === 'FRIENDS_ONLY') {
        return edge?.status === 'ACCEPTED';
      }
    }

    return privacy === 'PUBLIC';
  }
}
