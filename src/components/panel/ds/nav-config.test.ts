import { describe, expect, it } from "vitest";
import {
  filterStaffNav,
  isPanelNavGroup,
  staffNavLinks,
  type PanelNavItem,
} from "./nav-config";

const labels = (items: PanelNavItem[]) => items.map((i) => i.label);
const hrefs = (items: PanelNavItem[]) =>
  items.flatMap((i) => (isPanelNavGroup(i) ? i.children.map((c) => c.href) : [i.href]));

describe("staffNavLinks", () => {
  it("groups related modules for admins and keeps every page reachable", () => {
    const nav = staffNavLinks("admin");
    expect(labels(nav)).toEqual([
      "Markalar",
      "İş takibi",
      "Reklamlar",
      "İçerik",
      "Ekip",
      "Web site yönetimi",
      "Yönetim",
    ]);
    expect(hrefs(nav).sort()).toEqual(
      [
        "/brands", "/board", "/kampanyalar", "/kontrol", "/google-kontrol", "/toplantilar",
        "/notlar", "/takvim", "/paylasimlar", "/ekip", "/bildirimler", "/audit", "/oneriler",
        "/yedekler", "/sunucular", "/settings", "/vardiya", "/yoklama",
      ].sort(),
    );
  });

  it("hides links that need a permission the role lacks", () => {
    const links = hrefs(staffNavLinks(null));
    for (const href of ["/bildirimler", "/yoklama", "/sunucular"]) {
      expect(links).not.toContain(href);
    }
  });

  it("turns a group with one remaining link into a plain link", () => {
    const nav = filterStaffNav(staffNavLinks(null), (l) => ["/takvim", "/board"].includes(l.href));
    expect(nav).toEqual([
      { href: "/board", label: "Durum" },
      { href: "/takvim", label: "Takvim" },
    ]);
  });
});
