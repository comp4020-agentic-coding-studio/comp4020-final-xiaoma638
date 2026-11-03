import { JSDOM } from "jsdom";
import { expect, it } from "vitest";
import { baseUrl } from "./helpers.ts";

// /readme/ is where a marker reads the argument, so every link and image on
// it that points back into this app has to open. A relative link to a file
// the app doesn't serve (a .md report, say) reads fine on GitHub and 404s
// here; link those to GitHub instead.
it("serves every same-site link and image on /readme/", async () => {
  const page = new URL("/readme/", baseUrl);
  const res = await fetch(page);
  expect(res.status).toBe(200);
  const doc = new JSDOM(await res.text()).window.document;
  const targets = [
    ...[...doc.querySelectorAll("main a[href]")].map((a) => a.getAttribute("href")!),
    ...[...doc.querySelectorAll("main img[src]")].map((i) => i.getAttribute("src")!),
  ]
    .map((href) => new URL(href, page))
    .filter((url) => url.origin === page.origin && url.pathname !== page.pathname);

  const broken: string[] = [];
  for (const url of new Set(targets.map((u) => u.href))) {
    const r = await fetch(url, { redirect: "manual" });
    if (r.status !== 200) broken.push(`${r.status} ${new URL(url).pathname}`);
  }
  expect(broken, "links on /readme/ that don't open").toEqual([]);
});

it("starts the form a /readme/ visitor picked", async () => {
  const page = new URL("/readme/", baseUrl);
  const doc = new JSDOM(await (await fetch(page)).text()).window.document;
  const link = (label: string) =>
    [...doc.querySelectorAll("main a[href]")].find((a) => a.textContent?.trim() === label)?.getAttribute("href");
  const host = link("Host a review");
  const join = link("Join with a code");
  expect(host, "no Host a review link").toBeTruthy();
  expect(join, "no Join with a code link").toBeTruthy();
  const form = async (href: string) => new JSDOM(await (await fetch(new URL(href, page))).text()).window.document;
  const hostPage = await form(host!);
  expect(hostPage.querySelector("#org-name"), "Host link should open the create form").not.toBeNull();
  const joinPage = await form(join!);
  expect(joinPage.querySelector("#join-code"), "Join link should open the join form").not.toBeNull();
});
