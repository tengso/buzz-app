import { browserHostEnabled } from "../identity/browser";
import { archiveHides } from "../relay/identity-archives";
import type { RelaySession } from "../relay/session";
import type { ChannelSummary } from "../relay/contracts";

export function teamRecipients(session: RelaySession) {
  if (!browserHostEnabled()) return [];
  const snapshot = session.teamAgents.snapshot();
  if (snapshot.status !== "ready" || snapshot.error) return [];
  return snapshot.identities.filter(
    (row) =>
      row.teamMember &&
      row.pubkey !== session.viewer &&
      !archiveHides(session.archives, row.pubkey, session.viewer),
  );
}

// The ACP mentions listener needs a notification tag, not visible @text.
// Never expand a group DM, a channel, or a stale conversation's recipients.
export function directAgentTarget(
  channel: ChannelSummary | undefined,
  viewer: string | undefined,
  team: readonly { pubkey: string }[],
) {
  if (
    !viewer ||
    channel?.channelType !== "dm" ||
    channel.cached ||
    channel.readOnly ||
    channel.archived ||
    channel.members?.length !== 2 ||
    !channel.members.includes(viewer)
  )
    return;
  return channel.members.find(
    (key) => key !== viewer && team.some((a) => a.pubkey === key),
  );
}
