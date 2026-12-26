import { readRoster } from "../communities/roster";
import type { RelayReader } from "../relay/reader";
import type { AgentLibrary } from "./library";
import { readRelayLibrary } from "./relay-library";

/** The community's agent team: agents a community owner (or the viewer)
 * registered (kind 30177) that register agents of their own, such as
 * team-builder's Chief of Agents, followed by the agents they registered. */
export async function readTeamAgents(
  reader: RelayReader,
  viewer: string,
  relayAuthor: string | undefined,
  signal: AbortSignal,
): Promise<AgentLibrary> {
  const roster = relayAuthor
    ? await readRoster(
        {
          relayAuthor,
          read: (filters, settings) => reader.read(filters, settings),
        },
        signal,
      )
    : null;
  const membersByKey = new Map(roster?.map((row) => [row.pubkey, row.role]));
  const owners = new Set(
    (roster ?? [])
      .filter((row) => row.role === "owner")
      .map((row) => row.pubkey),
  );
  const registered = await Promise.all(
    [...new Set([...owners, viewer])].map(async (owner) => ({
      owner,
      ...(await readRelayLibrary(reader, owner, signal)),
    })),
  );
  // Only a community owner's registered leads can establish team DM eligibility.
  // The viewer's own inventory remains display-only for non-owners.
  const verified = new Set(
    registered.flatMap(({ owner, identities }) =>
      owners.has(owner) && membersByKey.has(viewer)
        ? identities
            .map((row) => row.pubkey)
            .filter((key) => membersByKey.has(key))
        : [],
    ),
  );
  const leads = [
    ...new Map(
      registered
        .flatMap((library) => library.identities)
        .map((lead) => [lead.pubkey, lead]),
    ).values(),
  ];
  const teams = await Promise.all(
    leads.map(async (lead) => ({
      lead,
      members: (await readRelayLibrary(reader, lead.pubkey, signal)).identities,
    })),
  );
  const identities = new Map<string, AgentLibrary["identities"][number]>();
  for (const { lead, members } of teams) {
    if (!members.length) continue;
    identities.set(lead.pubkey, {
      pubkey: lead.pubkey,
      name: lead.name,
      ...(verified.has(lead.pubkey) ? { teamMember: true as const } : {}),
    });
  }
  for (const { lead, members } of teams)
    for (const member of members)
      if (
        member.pubkey !== viewer &&
        !owners.has(member.pubkey) &&
        !identities.has(member.pubkey)
      )
        identities.set(member.pubkey, {
          pubkey: member.pubkey,
          name: member.name,
          ...(verified.has(lead.pubkey) && membersByKey.has(member.pubkey)
            ? { teamMember: true as const }
            : {}),
        });
  return { definitions: [], identities: [...identities.values()] };
}
