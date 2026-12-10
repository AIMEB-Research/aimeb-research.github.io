# aimeb-research.github.io

Official website of **AIMEB: Adaptive Intelligence for Materials, Energy, and Biosystems**, an independent collaborative research initiative. It is live at **https://aimeb.org**.

The site is a plain [Jekyll](https://jekyllrb.com) site. **GitHub Pages builds it automatically** when something is merged into `main`. You don't need a build step, Node or a framework. Keep `CNAME` (domain) and the DNS settings as they are.

## Updating content (no coding needed)

Most changes are edits to a single YAML file in `_data/`:

| To change… | Edit | Notes |
|---|---|---|
| Current projects | `_data/projects.yml` | High-level descriptions only. Add no unpublished results, target journals or co-author names until the work is public. |
| People | `_data/people.yml` | Add a profile only after the person agrees to it. `groups:` takes one or more of `leadership`, `member`, `external` (collaborators who aren't members); the People-page filters use it. |
| Publications, preprints, software, datasets | `_data/outputs.yml` | Add verified public items only, with a DOI or a GitHub/Zenodo link. Give every entry a quoted `date` (`"YYYY-MM-DD"`, `"YYYY-MM"` or `"YYYY"`) and a few `themes`: the Outputs page sorts by date and searches titles, authors, venues and themes. `origin: prior` marks members' earlier work. |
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
scripts/, Makefile   Linux setup and local build/check commands
.github/workflows/   build check on Ubuntu for every pull request
index.html, research/, people/, outputs/, collaborations/, news/, contact/
```

## Design

The site follows the dark teal design from the AIMEB visual blueprint (v2.0). All colours, fonts and spacing are set as tokens at the top of `assets/css/main.css`, so changing the palette means editing one place.

## Working on the site in Linux

You only need this to preview changes before pushing. Small text edits can be made on GitHub directly. Tested on Ubuntu 22.04/24.04 and Debian 12; it also works in WSL2 on Windows.

```bash
git clone https://github.com/AIMEB-Research/aimeb-research.github.io.git
cd aimeb-research.github.io
./scripts/setup-linux.sh   # once: installs Ruby, build tools and the gems (into vendor/)
make serve                 # http://localhost:4000, rebuilds as you edit
make check                 # production build, then link and HTML check
```

Fedora (dnf) and Arch (pacman) are also handled by the setup script.

The same build and check run on Ubuntu in GitHub Actions for every pull request (`.github/workflows/check.yml`). A broken link or template error shows up as a red ✗ on the PR before anything reaches aimeb.org. The workflow does not deploy; GitHub Pages still publishes `main`.

## Launch checklist

- [ ] Create the `contact@aimeb.org` mailbox, or change `contact_email` in `_config.yml`
- [ ] Mehrdad approves the wording for MCFD, and supplies the summaries for CARBON-INTEL and QMAT
- [ ] Confirm Mehrdad's profile (affiliation, ORCID, expertise)
- [ ] Add consented member profiles
- [ ] Check the pillar tags in `_data/pillars.yml`
- [ ] Mehrdad approves the four project descriptions in `_data/projects.yml` (and confirms co-authors are happy for them to be listed)
- [ ] Check the six published papers in `_data/outputs.yml` against the publisher records
- [ ] Turn on "Enforce HTTPS" in Settings → Pages
- [ ] Test on mobile, and check keyboard navigation and colour contrast
- [ ] Add the site to Google Search Console and submit `https://aimeb.org/sitemap.xml`
- [ ] Add DOI/ORCID links, plus a Zenodo community if we create one
