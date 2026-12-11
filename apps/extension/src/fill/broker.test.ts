import { describe, expect, it, vi } from "vitest";
import { type BrokerDeps, createFillBroker, type Sender } from "./broker.ts";
import type { FillTarget, FrameInfo } from "./frames.ts";
import type { ContentMessage } from "./messages.ts";

// K-403: the service worker answers only the extension's menu page, finds the frame whose content
// script opened the menu in the tab's frame tree at the time of each request, and sends a password
// only to that document
const ID = "abcdefghijklmnopabcdefghijklmnop";
const NONCE = "0123456789abcdef0123456789abcdef";
const PORTAL = "https://portal.weber-haustechnik.test/login";
const MENU_URL = `chrome-extension://${ID}/src/menu/menu.html#${NONCE}`;

/**
 * The tab's content scripts: the one in `owner` opened the menu and answers for its nonce; every
 * other message gets `answer`
 */
const setup = (frames: FrameInfo[] | undefined, owner = 0, answer: unknown = { ok: true }) => {
  const deps = {
    extensionId: ID,
    menuPath: "/src/menu/menu.html",
    frames: vi.fn(async (_tab: number) => frames),
    send: vi.fn(
      async (_tab: number, message: ContentMessage, target: FillTarget): Promise<unknown> => {
        if (message.type !== "kennwort-owns") return answer;
        if (target.frameId !== owner || message.nonce !== NONCE)
          throw new Error("Could not establish connection. Receiving end does not exist.");
        return { ok: true };
      },
    ),
    openPopup: vi.fn(async () => {}),
  } satisfies BrokerDeps;
  /** What reached a content script besides the question who opened the menu */
  const delivered = () =>
    deps.send.mock.calls.filter(([, message]) => message.type !== "kennwort-owns");
  return { deps, delivered, broker: createFillBroker(deps) };
};
const topFrames = (url = PORTAL): FrameInfo[] => [
  { frameId: 0, parentFrameId: -1, url, documentId: "doc-top" },
];
const menu: Sender = { id: ID, url: MENU_URL, frameId: 7, tab: { id: 3 } };
const fill = (addresses = [PORTAL]) => ({
  type: "menu-fill",
  nonce: NONCE,
  addresses,
  username: "jonas.weber",
  password: "Kupfer-Rohr-17!",
});

describe("the fill broker", () => {
  it("tells the menu the exact host of the frame that opened it", async () => {
    const { broker, deps } = setup(topFrames());
    expect(await broker({ type: "menu-page", nonce: NONCE }, menu)).toEqual({
      ok: true,
      host: "portal.weber-haustechnik.test",
    });
    expect(deps.frames).toHaveBeenCalledWith(3);
  });

  // K-407: Firefox serves the menu under moz-extension://<uuid>, Safari under
  // safari-web-extension://<uuid> (MDN, web_accessible_resources); the ID is still the extension's
  it.each([
    "moz-extension://0f8d3a4e-7b1c-4c3e-9a51-2d6f8e9b7c10",
    "safari-web-extension://E2C2B5A3-2D69-4D6A-B8A3-9E1F5C8F2C41",
  ])("answers the menu served under %s", async (origin) => {
    const { broker } = setup(topFrames());
    const sender = { ...menu, url: `${origin}/src/menu/menu.html#${NONCE}` };
    expect(await broker({ type: "menu-page", nonce: NONCE }, sender)).toEqual({
      ok: true,
      host: "portal.weber-haustechnik.test",
    });
  });

  it("sends the login to the checked frame's document only", async () => {
    const { broker, delivered } = setup(topFrames());
    expect(await broker(fill(), menu)).toEqual({ ok: true });
    expect(delivered()).toEqual([
      [
        3,
        {
          type: "kennwort-fill",
          nonce: NONCE,
          host: "portal.weber-haustechnik.test",
          username: "jonas.weber",
          password: "Kupfer-Rohr-17!",
        },
        { frameId: 0, documentId: "doc-top", url: PORTAL },
      ],
    ]);
  });

  it("finds the menu's frame among several by asking their content scripts", async () => {
    const frames: FrameInfo[] = [
      ...topFrames(),
      { frameId: 4, parentFrameId: 0, url: "https://portal.weber-haustechnik.test/sso" },
      { frameId: 5, parentFrameId: 0, url: "about:blank" },
    ];
    const { broker, deps, delivered } = setup(frames, 4);
    expect(await broker(fill(), menu)).toEqual({ ok: true });
    expect(delivered()[0]?.[2]).toEqual({
      frameId: 4,
      url: "https://portal.weber-haustechnik.test/sso",
    });
    // about:blank runs no content script and is not asked
    const asked = deps.send.mock.calls.map(([, , target]) => target.frameId);
    expect(asked).not.toContain(5);
  });

  it("refuses when no frame or more than one claims the menu", async () => {
    const { broker, delivered } = setup(topFrames(), 9);
    expect(await broker(fill(), menu)).toEqual({ ok: false, error: "unknown-frame" });
    const twice = setup([...topFrames(), { frameId: 1, parentFrameId: 0, url: PORTAL }]);
    twice.deps.send.mockImplementation(async () => ({ ok: true }));
    expect(await twice.broker(fill(), menu)).toEqual({ ok: false, error: "unknown-frame" });
    expect(delivered()).toEqual([]);
    expect(twice.delivered()).toEqual([]);
  });

  it("checks the frame's address at fill time, not when the menu opened", async () => {
    const { broker, deps, delivered } = setup(topFrames());
    deps.frames.mockResolvedValueOnce(topFrames("https://portal-weber-haustechnik.test/login"));
    expect(await broker(fill(), menu)).toEqual({ ok: false, error: "no-match" });
    expect(delivered()).toEqual([]);
  });

  it.each([
    "https://portal.weber-haustechnik.test.evil.test/login",
    "https://www.portal.weber-haustechnik.test/",
    "http://portal.weber-haustechnik.test/login",
  ])("sends nothing to %s", async (url) => {
    const { broker, delivered } = setup(topFrames(url));
    expect(await broker(fill(), menu)).toEqual({ ok: false, error: "no-match" });
    expect(delivered()).toEqual([]);
  });

  it("sends nothing into a foreign frame on a matching page", async () => {
    const frames: FrameInfo[] = [
      { frameId: 0, parentFrameId: -1, url: PORTAL },
      { frameId: 2, parentFrameId: 0, url: "https://portal.weber-haustechnik.test:8443/" },
    ];
    const { broker, delivered } = setup(frames, 2);
    expect(await broker(fill(["https://portal.weber-haustechnik.test:8443/"]), menu)).toEqual({
      ok: false,
      error: "foreign-frame",
    });
    expect(await broker({ type: "menu-page", nonce: NONCE }, menu)).toEqual({
      ok: false,
      error: "foreign-frame",
    });
    expect(delivered()).toEqual([]);
  });

  it.each<[string, Sender]>([
    ["a content script", { id: ID, url: PORTAL, frameId: 7, tab: { id: 3 } }],
    ["another extension", { id: "other", url: MENU_URL, frameId: 7, tab: { id: 3 } }],
    ["another page of the extension", { ...menu, url: `chrome-extension://${ID}/popup.html` }],
    ["the menu's path on a web page", { ...menu, url: `https://evil.test/src/menu/menu.html` }],
    [
      "the menu's path under webkit-extension:",
      { ...menu, url: `webkit-extension://x/src/menu/menu.html` },
    ],
    ["the menu outside a tab", { id: ID, url: MENU_URL, frameId: 7 }],
    ["the menu as a top frame", { ...menu, frameId: 0 }],
  ])("answers %s with a refusal", async (_name, sender) => {
    const { broker, deps } = setup(topFrames());
    expect(await broker(fill(), sender)).toEqual({ ok: false, error: "not-menu" });
    expect(deps.frames).not.toHaveBeenCalled();
    expect(deps.send).not.toHaveBeenCalled();
  });

  it("ignores messages that are not the menu's", async () => {
    const { broker } = setup(topFrames());
    expect(await broker({ type: "menu-fill", nonce: "short" }, menu)).toBeUndefined();
    expect(await broker("hello", menu)).toBeUndefined();
    expect(await broker({ ...fill(), addresses: [1] }, menu)).toBeUndefined();
  });

  it("passes on what the content script refuses, and a failed delivery", async () => {
    const hidden = setup(topFrames(), 0, { ok: false, error: "menu-hidden" });
    expect(await hidden.broker(fill(), menu)).toEqual({ ok: false, error: "menu-hidden" });
    expect(await setup(topFrames(), 0, null).broker(fill(), menu)).toEqual({
      ok: false,
      error: "not-delivered",
    });
    expect(await setup(topFrames(), 0, "?").broker(fill(), menu)).toEqual({
      ok: false,
      error: "not-delivered",
    });
  });

  it("refuses when the frame tree cannot be read", async () => {
    const { broker, deps } = setup(undefined);
    expect(await broker(fill(), menu)).toEqual({ ok: false, error: "unknown-frame" });
    deps.frames.mockRejectedValueOnce(new Error("no tab"));
    expect(await broker(fill(), menu)).toEqual({ ok: false, error: "unknown-frame" });
  });

  it("passes size and close on to the menu's frame", async () => {
    const { broker, delivered } = setup(topFrames());
    await broker({ type: "menu-size", nonce: NONCE, height: 180 }, menu);
    await broker({ type: "menu-close", nonce: NONCE }, menu);
    expect(delivered().map(([, message]) => message)).toEqual([
      { type: "kennwort-menu-size", nonce: NONCE, height: 180 },
      { type: "kennwort-menu-close", nonce: NONCE },
    ]);
  });

  it("opens the popup to unlock", async () => {
    const { broker, deps } = setup(topFrames());
    expect(await broker({ type: "menu-unlock" }, menu)).toEqual({ ok: true });
    expect(deps.openPopup).toHaveBeenCalled();
  });
});

// #183: a one-time code is treated like the password: only from the menu, only to the exact host,
// never into a foreign frame, only to the one checked document
describe("the fill broker and one-time codes", () => {
  const code = (addresses = [PORTAL]) => ({
    type: "menu-fill-code",
    nonce: NONCE,
    addresses,
    code: "287082",
  });

  it("sends the code to the checked frame's document only, without the login", async () => {
    const { broker, delivered } = setup(topFrames());
    expect(await broker(code(), menu)).toEqual({ ok: true });
    expect(delivered()).toEqual([
      [
        3,
        {
          type: "kennwort-fill-code",
          nonce: NONCE,
          host: "portal.weber-haustechnik.test",
          code: "287082",
        },
        { frameId: 0, documentId: "doc-top", url: PORTAL },
      ],
    ]);
  });

  it.each([
    ["a look-alike host", "https://portal-weber-haustechnik.test/code"],
    ["a subdomain", "https://www.portal.weber-haustechnik.test/code"],
    ["the parent domain", "https://weber-haustechnik.test/code"],
    ["the host as a label of another", "https://portal.weber-haustechnik.test.evil.test/code"],
    ["http for an entry stored for https", "http://portal.weber-haustechnik.test/code"],
  ])("sends no code to %s", async (_name, url) => {
    const { broker, delivered } = setup(topFrames(url));
    expect(await broker(code(), menu)).toEqual({ ok: false, error: "no-match" });
    expect(delivered()).toEqual([]);
  });

  it("checks the frame's address when the code is filled, not when the menu opened", async () => {
    const { broker, deps, delivered } = setup(topFrames());
    expect(await broker({ type: "menu-page", nonce: NONCE }, menu)).toMatchObject({ ok: true });
    deps.frames.mockResolvedValueOnce(topFrames("https://portal-weber-haustechnik.test/code"));
    expect(await broker(code(), menu)).toEqual({ ok: false, error: "no-match" });
    expect(delivered()).toEqual([]);
  });

  it("sends no code into a foreign frame on a matching page", async () => {
    const frames: FrameInfo[] = [
      { frameId: 0, parentFrameId: -1, url: PORTAL },
      { frameId: 2, parentFrameId: 0, url: "https://sparkasse.test/code" },
    ];
    const { broker, delivered } = setup(frames, 2);
    expect(await broker(code(["https://sparkasse.test"]), menu)).toEqual({
      ok: false,
      error: "foreign-frame",
    });
    expect(delivered()).toEqual([]);
  });

  it("sends no code into a matching site framed by a foreign page", async () => {
    const frames: FrameInfo[] = [
      { frameId: 0, parentFrameId: -1, url: "https://evil.test/" },
      { frameId: 2, parentFrameId: 0, url: PORTAL },
    ];
    const { broker, delivered } = setup(frames, 2);
    expect(await broker(code(), menu)).toEqual({ ok: false, error: "foreign-frame" });
    expect(delivered()).toEqual([]);
  });

  it.each<[string, Sender]>([
    ["a content script", { id: ID, url: PORTAL, frameId: 7, tab: { id: 3 } }],
    ["another extension", { id: "other", url: MENU_URL, frameId: 7, tab: { id: 3 } }],
    ["the popup", { ...menu, url: `chrome-extension://${ID}/popup.html` }],
  ])("refuses a code from %s", async (_name, sender) => {
    const { broker, deps } = setup(topFrames());
    expect(await broker(code(), sender)).toEqual({ ok: false, error: "not-menu" });
    expect(deps.send).not.toHaveBeenCalled();
  });

  it("refuses a code no frame or two frames claim the menu for", async () => {
    const { broker, delivered } = setup(topFrames(), 9);
    expect(await broker(code(), menu)).toEqual({ ok: false, error: "unknown-frame" });
    expect(delivered()).toEqual([]);
  });

  it("tells the menu when it sits under a field for a one-time code", async () => {
    const { broker, deps } = setup(topFrames());
    deps.send.mockImplementation(async (_tab, message) =>
      message.type === "kennwort-owns" ? { ok: true, field: "code" } : { ok: true },
    );
    expect(await broker({ type: "menu-page", nonce: NONCE }, menu)).toEqual({
      ok: true,
      host: "portal.weber-haustechnik.test",
      field: "code",
    });
  });

  it("passes on that the menu stays open after a fill, when the menu asks for it", async () => {
    const { broker, delivered } = setup(topFrames());
    expect(await broker({ ...fill(), keep: true }, menu)).toEqual({ ok: true });
    expect(delivered()[0]?.[1]).toMatchObject({ type: "kennwort-fill", keep: true });
    await broker(fill(), menu);
    expect(delivered()[1]?.[1]).not.toHaveProperty("keep");
  });
});
