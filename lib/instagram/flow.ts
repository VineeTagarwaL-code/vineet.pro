import {
  getFollowStatus,
  getMediaShortcode,
  getUsername,
  listComments,
  replyToComment,
  sendButtons,
  sendText,
} from "./graph";
import {
  cached,
  claimComment,
  claimSweep,
  isCommentClaimed,
  releaseComment,
  claimOpener,
  clearPending,
  getPending,
  releaseOpener,
  setPending,
} from "./store";
import {
  findTrigger,
  loadTriggers,
  matchTrigger,
  type ResolvedTrigger,
} from "./triggers";

const PAYLOAD_PREFIX = "GET:";

export type CommentEvent = {
  igUserId: string;
  commentId: string;
  mediaId?: string;
  fromId: string;
  text: string;
};

export type MessagingEvent = {
  igUserId: string;
  senderId: string;
  postbackPayload?: string;
  text?: string;
  isEcho?: boolean;
};

function log(event: string, data: Record<string, unknown>) {
  console.log(JSON.stringify({ scope: "instagram", event, ...data }));
}

async function reelCodeFor(
  mediaId: string | undefined,
): Promise<string | null> {
  if (!mediaId) return null;
  return cached(
    `ig:media:${mediaId}`,
    30,
    async () => (await getMediaShortcode(mediaId)).shortcode ?? null,
  );
}

function pick<T>(items: T[]): T | undefined {
  return items[Math.floor(Math.random() * items.length)];
}

export async function handleComment(e: CommentEvent): Promise<void> {
  if (e.fromId === e.igUserId) return;

  const triggers = await loadTriggers();
  const reelCode = await reelCodeFor(e.mediaId);
  const trigger = matchTrigger(triggers, reelCode, e.text);
  if (!trigger) {
    log("comment_no_trigger", { reel: reelCode, comment: e.commentId });
    return;
  }

  if (!(await claimComment(e.commentId))) {
    log("comment_already_claimed", {
      slug: trigger.slug,
      comment: e.commentId,
    });
    return;
  }
  if (!(await claimOpener(trigger.slug, e.fromId))) {
    log("opener_skipped_duplicate", { slug: trigger.slug, user: e.fromId });
    return;
  }

  try {
    await sendButtons(e.igUserId, { comment_id: e.commentId }, trigger.opener, [
      {
        type: "postback",
        payload: `${PAYLOAD_PREFIX}${trigger.slug}`,
        title: trigger.openerButton,
      },
    ]);
  } catch (err) {
    log("opener_buttons_failed", { slug: trigger.slug, error: String(err) });
    try {
      await sendText(
        e.igUserId,
        { comment_id: e.commentId },
        `${trigger.opener}\n\nJust reply to this message and I'll send it over 👇`,
      );
    } catch (fallbackErr) {
      await releaseOpener(trigger.slug, e.fromId);
      await releaseComment(e.commentId);
      log("opener_failed", { slug: trigger.slug, error: String(fallbackErr) });
      throw fallbackErr;
    }
  }
  await setPending(e.fromId, trigger.slug);
  log("opener_sent", { slug: trigger.slug, user: e.fromId, reel: reelCode });

  const publicReply = pick(trigger.publicReplies);
  if (publicReply) {
    await replyToComment(e.commentId, publicReply).catch((err) =>
      log("public_reply_failed", { slug: trigger.slug, error: String(err) }),
    );
  }
}

const SWEEP_WINDOW_MS = 24 * 60 * 60 * 1000;

export async function sweepMedia(
  igUserId: string,
  mediaId: string | undefined,
): Promise<void> {
  if (!mediaId) return;
  const reelCode = await reelCodeFor(mediaId);
  const triggers = await loadTriggers();
  if (!reelCode || !triggers.some((t) => t.reelCodes.includes(reelCode)))
    return;
  if (!(await claimSweep(mediaId))) return;

  const since = Date.now() - SWEEP_WINDOW_MS;
  let replayed = 0;
  for (const c of await listComments(mediaId)) {
    if (!c.from || c.from.id === igUserId || c.text === undefined) continue;
    if (new Date(c.timestamp).getTime() < since) continue;
    if (!matchTrigger(triggers, reelCode, c.text)) continue;
    if (await isCommentClaimed(c.id)) continue;
    replayed++;
    await handleComment({
      igUserId,
      commentId: c.id,
      mediaId,
      fromId: c.from.id,
      text: c.text,
    }).catch((err) =>
      log("sweep_comment_failed", { comment: c.id, error: String(err) }),
    );
  }
  if (replayed) log("sweep_replayed", { reel: reelCode, replayed });
}

async function followsUs(senderId: string): Promise<boolean> {
  try {
    return (await getFollowStatus(senderId)).is_user_follow_business === true;
  } catch (err) {
    log("follow_check_failed", { user: senderId, error: String(err) });
    return true;
  }
}

async function deliver(
  igUserId: string,
  senderId: string,
  trigger: ResolvedTrigger,
) {
  if (trigger.followGate && !(await followsUs(senderId))) {
    const username = await cached(
      `ig:username:${igUserId}`,
      30,
      async () => (await getUsername(igUserId)).username,
    );
    await sendButtons(igUserId, { id: senderId }, trigger.followPrompt, [
      {
        type: "web_url",
        url: `https://www.instagram.com/${username}/`,
        title: trigger.profileButton,
      },
      {
        type: "postback",
        payload: `${PAYLOAD_PREFIX}${trigger.slug}`,
        title: trigger.followButton,
      },
    ]);
    await setPending(senderId, trigger.slug);
    log("follow_prompt_sent", { slug: trigger.slug, user: senderId });
    return;
  }

  await sendButtons(igUserId, { id: senderId }, trigger.delivery, [
    { type: "web_url", url: trigger.url, title: trigger.linkButton },
  ]);
  await clearPending(senderId);
  log("link_delivered", { slug: trigger.slug, user: senderId });
}

export async function handleMessaging(e: MessagingEvent): Promise<void> {
  if (e.isEcho || e.senderId === e.igUserId) return;

  let slug: string | null = null;
  if (e.postbackPayload?.startsWith(PAYLOAD_PREFIX)) {
    slug = e.postbackPayload.slice(PAYLOAD_PREFIX.length);
  } else if (e.text !== undefined) {
    slug = await getPending(e.senderId);
  }
  if (!slug) return;

  const trigger = findTrigger(await loadTriggers(), slug);
  if (!trigger) {
    log("unknown_slug", { slug, user: e.senderId });
    return;
  }
  await deliver(e.igUserId, e.senderId, trigger);
}
