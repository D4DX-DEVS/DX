import { describe, expect, it } from "vitest";
import { siteStory, storeStory } from "./text";

const page = `
<header><nav><p>Home About Us Solutions</p></nav></header>
<h1>Zakion Energy &#8211; Solar EPC</h1>
<h2>About Zakion Energy</h2>
<p>Powering Homes. Empowering Businesses. Building a Sustainable Future.</p>
<p>We are a team of social entrepreneurs &amp; engineers dedicated to renewable energy and sustainable concepts.</p>
<p>Short.</p>
<h2>Our Story</h2>
<p>Founded in 2015, with successfully delivered home automation system projects.</p>
<header class="section-head"><h2>Why Choose Zakion?</h2></header>
<h3>Certified Engineers</h3><p>Experienced professionals.</p>
<h3>Premium Components</h3><p>Trusted brands.</p>
<h3>Subsidy Assistance</h3><p>Complete guidance.</p>
<script>var p = "<p>not text, a script</p>";</script>
<footer><p>Copyright 2026 Zakion Energy. All rights reserved and more words here.</p></footer>`;

describe("siteStory", () => {
  it("takes the About and Story sections as the body, with their headings", () => {
    const { body } = siteStory(page);
    expect(body).toBe(
      "<h2>About Zakion Energy</h2>" +
        "<p>Powering Homes. Empowering Businesses. Building a Sustainable Future.</p>" +
        "<p>We are a team of social entrepreneurs &amp; engineers dedicated to renewable energy and sustainable concepts.</p>" +
        "<h2>Our Story</h2>" +
        "<p>Founded in 2015, with successfully delivered home automation system projects.</p>",
    );
  });
  it("takes the items of the why-choose-us grid as the features", () => {
    expect(siteStory(page).features).toEqual(["Certified Engineers", "Premium Components", "Subsidy Assistance"]);
  });
  it("falls back to the page's longest paragraphs when there is no About section", () => {
    const long = "A long paragraph about what this company builds for its customers every single day.";
    const { body, features } = siteStory(`<h2>Welcome</h2><p>${long}</p><p>Too short to keep.</p>`);
    expect(body).toBe(`<p>${long}</p>`);
    expect(features).toEqual([]);
  });
  it("gives nothing for a page with no words", () => {
    expect(siteStory("<div><img src=x></div>")).toEqual({ body: "", features: [] });
  });
});

describe("storeStory", () => {
  it("turns paragraphs and bullet lines into HTML, and the bullets into features", () => {
    const { body, features } = storeStory(
      "Your complete Islamic companion.\nTrack every prayer.\n\nFeatures:\n• Prayer times\n• Quran with translation.\n- Qibla finder",
    );
    expect(body).toBe(
      "<p>Your complete Islamic companion. Track every prayer.</p><p>Features:</p>" +
        "<ul><li>Prayer times</li><li>Quran with translation.</li><li>Qibla finder</li></ul>",
    );
    expect(features).toEqual(["Prayer times", "Quran with translation", "Qibla finder"]);
  });
  it("reads Play's description, which comes as HTML with line breaks", () => {
    expect(storeStory("Hello &amp; welcome.<br><br>✓ Fast<br>✓ Free").features).toEqual(["Fast", "Free"]);
  });
});
