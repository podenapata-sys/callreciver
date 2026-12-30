import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { ConsumeResult, NewLead, Store, UsageService } from "./types";
import { currentMonth } from "./types";

/**
 * Supabase store. Uses the signed-in user's session (publishable key + cookies),
 * never the service role key, so row level security applies to every query.
 */
export class SupabaseStore implements Store {
  constructor(
    private readonly db: SupabaseClient,
    private readonly ownerId: string,
  ) {}

  async consumeUsage(service: UsageService, group: readonly UsageService[], limit: number): Promise<ConsumeResult> {
    const { data, error } = await this.db.rpc("consume_api_usage", {
      p_service: service,
      p_group: [...group],
      p_limit: limit,
    });
    if (error) throw new Error(`Usage check failed: ${error.message}`);
    const row = (Array.isArray(data) ? data[0] : data) as { allowed: boolean; used: number } | undefined;
    if (!row) throw new Error("Usage check returned nothing");
    return { allowed: row.allowed, used: row.used };
  }

  async usageThisMonth(group: readonly UsageService[]): Promise<number> {
    const { data, error } = await this.db
      .from("api_usage")
      .select("request_count")
      .eq("month", currentMonth())
      .in("service", [...group]);
    if (error) throw new Error(`Usage read failed: ${error.message}`);
    return (data ?? []).reduce((sum, r) => sum + (r.request_count as number), 0);
  }

  async saveLead(lead: NewLead): Promise<{ created: boolean }> {
    const { data, error } = await this.db
      .from("leads")
      .upsert(
        {
          owner_id: this.ownerId,
          place_id: lead.placeId,
          niche: lead.niche,
          city: lead.city,
          website_state: lead.websiteState,
        },
        { onConflict: "owner_id,place_id", ignoreDuplicates: true },
      )
      .select("id");
    if (error) throw new Error(`Saving lead failed: ${error.message}`);
    return { created: (data ?? []).length > 0 };
  }

  async savedPlaceIds(placeIds: string[]): Promise<Set<string>> {
    if (placeIds.length === 0) return new Set();
    const { data, error } = await this.db.from("leads").select("place_id").in("place_id", placeIds);
    if (error) throw new Error(`Reading saved leads failed: ${error.message}`);
    return new Set((data ?? []).map((r) => r.place_id as string));
  }
}
