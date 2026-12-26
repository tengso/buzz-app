import { finalizeEvent, generateSecretKey, getPublicKey } from "nostr-tools";
import { describe, expect, it } from "vitest";
import type { ReadFilter, RelayEvent } from "../relay/events";
import { readTeamAgents } from "./team-agents";

const key = () => {
  const secret = generateSecretKey();
  return { secret, pubkey: getPublicKey(secret) };
};
const register = (owner: Uint8Array, agent: string, name: string) =>
  finalizeEvent(
    {
      kind: 30177,
      created_at: 1_700_000_000,
      tags: [["d", agent]],
      content: JSON.stringify({ name }),
    },
    owner,
  ) as unknown as RelayEvent;

describe("readTeamAgents", () => {
  it("lists the owner's team to any member, without old agents", async () => {
    const relay = key();
    const owner = key();
    const viewer = key();
    const coa = key();
    const old = key();
    const worker = key();
    const events = [
      finalizeEvent(
        {
          kind: 13534,
          created_at: 1_700_000_000,
          tags: [
            ["member", owner.pubkey, "owner"],
            ["member", viewer.pubkey, "member"],
          ],
          content: "",
        },
        relay.secret,
      ) as unknown as RelayEvent,
      register(owner.secret, coa.pubkey, "Chief of Agents"),
      register(owner.secret, old.pubkey, "Fizz"),
      register(coa.secret, worker.pubkey, "Builder"),
    ];
    const reader = {
      read: async (filters: readonly ReadFilter[]) =>
        events.filter((event) =>
          filters.some((filter) => filter.authors?.includes(event.pubkey)),
        ),
    };
    const team = await readTeamAgents(
      reader,
      viewer.pubkey,
      relay.pubkey,
      new AbortController().signal,
    );
    expect(team.identities).toEqual([
      { pubkey: coa.pubkey, name: "Chief of Agents" },
      { pubkey: worker.pubkey, name: "Builder" },
    ]);
    expect(team.definitions).toEqual([]);
    // Registration alone did not grant DM eligibility. Both agent identities
    // must also be on the current community roster.
    const roster = (keys: string[]) =>
      finalizeEvent(
        {
          kind: 13534,
          created_at: 1_700_000_001,
          content: "",
          tags: [
            ["member", owner.pubkey, "owner"],
            ...keys.map((k) => ["member", k, "member"]),
          ],
        },
        relay.secret,
      ) as unknown as RelayEvent;
    const eligible = async (keys: string[]) => {
      events[0] = roster(keys);
      const result = await readTeamAgents(
        reader,
        viewer.pubkey,
        relay.pubkey,
        new AbortController().signal,
      );
      return result.identities.filter((x) => x.teamMember).map((x) => x.pubkey);
    };
    expect(await eligible([viewer.pubkey, coa.pubkey, worker.pubkey])).toEqual([
      coa.pubkey,
      worker.pubkey,
    ]);
    expect(await eligible([viewer.pubkey, coa.pubkey])).toEqual([coa.pubkey]);
    expect(await eligible([viewer.pubkey, worker.pubkey])).toEqual([]);
    expect(await eligible([coa.pubkey, worker.pubkey])).toEqual([]);
    events[1] = register(viewer.secret, coa.pubkey, "Not an owner");
    expect(await eligible([viewer.pubkey, coa.pubkey, worker.pubkey])).toEqual(
      [],
    );
  });
});
