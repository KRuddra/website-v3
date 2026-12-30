import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ProfileCard } from "./ProfileCard";

const html = renderToStaticMarkup(
  <ProfileCard profile={{ name: "Ruddra", age: 20, belt: { color: "white", stripes: 1 } }} />,
);

describe("ProfileCard", () => {
  it("shows the name and age", () => {
    expect(html).toMatch(/<p[^>]*>Ruddra, (<!-- -->)?20<\/p>|<p[^>]*>Ruddra, <!-- -->20<\/p>/);
  });

  it("gives the belt hidden text and hides the drawing", () => {
    expect(html).toMatch(/<span[^>]*>White belt, 1 stripe<\/span>/);
    expect(html).toMatch(/<div[^>]*aria-hidden="true"/);
  });

  it("renders the figure as a decorative image", () => {
    const imgs = html.match(/<img\b[^>]*>/g) ?? [];
    expect(imgs).toHaveLength(1);
    expect(imgs[0]).toContain('alt=""');
    expect(imgs[0]).toContain('src="/phone/mybjj/figure.png"');
  });

  it("draws one stripe at 12.6% and 9.2% wide", () => {
    expect(html).toContain("left:12.6%;width:9.2%");
    expect(html.match(/left:[\d.]+%;width/g)).toHaveLength(1);
  });

  it("draws more stripes for a higher rank", () => {
    const three = renderToStaticMarkup(
      <ProfileCard profile={{ name: "A", age: 1, belt: { color: "white", stripes: 3 } }} />,
    );
    expect(three.match(/left:[\d.]+%;width/g)).toHaveLength(3);
    expect(three).toContain("White belt, 3 stripes");
  });
});
