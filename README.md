# aimeb-research.github.io

Official website of **AIMEB: Adaptive Intelligence for Materials, Energy and Biosystems**, an independent collaborative research initiative. It is live at **https://aimeb.org**.

The site is a plain [Jekyll](https://jekyllrb.com) site. **GitHub Pages builds it automatically** when something is merged into `main`. You don't need a build step, Node or a framework. Keep `CNAME` (domain) and the DNS settings as they are.

## Updating content (no coding needed)

Most changes are edits to a single YAML file in `_data/`:

| To change… | Edit | Notes |
|---|---|---|
| People | `_data/people.yml` | Add a profile only after the person agrees to it. `group: external` marks collaborators who aren't members. |
| Publications, software, datasets | `_data/outputs.yml` | Add verified public items only, with a DOI or a GitHub/Zenodo link. `origin: prior` marks members' earlier work. |
| News, stories, events | `_data/news.yml` | Put the newest item first. |
| The 8 research pillars and explorer tags | `_data/pillars.yml` | The `problems` / `methods` / `scales` tags drive the filters on /research/. |
| Collaboration themes | `_data/collaborations.yml` | Keep `status` honest: `example`, `exploring` or `active`. |
| Flagship programmes | `_programmes/*.md` | One file per programme, using the same Question → Approach → Evidence → People → Outputs structure. A new file creates the page `/research/<file-name>/` automatically. |
| Contact email, navigation, site description | `_config.yml` | |

Each data file starts with a commented template you can copy.

**Before adding anything, check the blueprint's rules:** use approved content only, show each item's status honestly, and keep credentials and private research out of this public repository.

## Structure

```
_config.yml          site settings, navigation, contact email
_data/               all editable content (people, outputs, news, pillars…)
_programmes/         flagship programme pages
_layouts/ _includes/ page templates (header, footer, hero graphic)
assets/css/main.css  all styles; design tokens at the top
assets/js/main.js    filters + mobile menu (the site still works without JS)
index.html, research/, people/, outputs/, collaborations/, news/, contact/
```

## Two design directions

The blueprint asks for two visual directions, so both are built into the same stylesheet:

- **A, "Deep field"** (default): dark teal, following the blueprint.
- **B, "Lab notebook"**: warm paper, ink and copper, with serif headings.

To preview B, add `?look=b` to any URL (for example `https://aimeb.org/?look=b`). Use `?look=a` to switch back. Once the team picks one, we can make it the only look and remove the switch from `_layouts/default.html`.

## Previewing locally (optional)

```bash
bundle install
bundle exec jekyll serve   # then open http://localhost:4000
```

## Launch checklist

- [ ] Create the `contact@aimeb.org` mailbox, or change `contact_email` in `_config.yml`
- [ ] Mehrdad approves the wording for MCFD, and supplies the summaries for CARBON-INTEL and QMAT
- [ ] Confirm Mehrdad's profile (affiliation, ORCID, expertise)
- [ ] Add consented member profiles
- [ ] Check the pillar tags in `_data/pillars.yml`
- [ ] Turn on "Enforce HTTPS" in Settings → Pages
- [ ] Test on mobile, and check keyboard navigation and colour contrast
- [ ] Add the site to Google Search Console and submit `https://aimeb.org/sitemap.xml`
- [ ] Add DOI/ORCID links, plus a Zenodo community if we create one
