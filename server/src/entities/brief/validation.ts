import { isHttpUrl, isSlug } from "../../utils/text";
import { BRIEF_LEVELS, type BriefProps } from ".";
import { BriefInvariantError } from "./errors";

const MAX_SECTIONS = 20;
const MAX_ITEMS = 300;
const MAX_TEXT = 500;
const MAX_DETAIL = 4000;

export function assertValidBrief(brief: BriefProps): void {
   if (brief.sections.length > MAX_SECTIONS) {
      throw new BriefInvariantError(`at most ${MAX_SECTIONS} sections`, "sections");
   }
   const sectionIds = new Set<string>();
   const itemIds = new Set<string>();
   for (const section of brief.sections) {
      assertId(section.id, sectionIds, "section");
      if (section.title.trim() === "") {
         throw new BriefInvariantError("a section needs a title", "sections", section.id);
      }
      for (const item of section.items) {
         assertId(item.id, itemIds, "item");
         if (!BRIEF_LEVELS.includes(item.level)) {
            throw new BriefInvariantError(`unknown level "${item.level}"`, "level", item.level);
         }
         if (item.text.trim() === "" || item.text.length > MAX_TEXT) {
            throw new BriefInvariantError(
               `an item's text is 1 to ${MAX_TEXT} characters`,
               "text",
               item.id,
            );
         }
         if (item.detail !== null && item.detail.length > MAX_DETAIL) {
            throw new BriefInvariantError(
               `an item's detail is at most ${MAX_DETAIL} characters`,
               "detail",
               item.id,
            );
         }
         for (const link of item.links) {
            if (!isHttpUrl(link.url)) {
               throw new BriefInvariantError(`not an http(s) url: ${link.url}`, "links", link.url);
            }
         }
      }
   }
   if (itemIds.size > MAX_ITEMS) {
      throw new BriefInvariantError(`at most ${MAX_ITEMS} items`, "sections");
   }
}

function assertId(id: string, seen: Set<string>, what: string): void {
   if (!isSlug(id)) {
      throw new BriefInvariantError(`a ${what} id is lowercase-hyphenated: "${id}"`, "id", id);
   }
   if (seen.has(id)) throw new BriefInvariantError(`two ${what}s share the id "${id}"`, "id", id);
   seen.add(id);
}
