# AIMEB website

AIMEB is an independent collaborative research initiative in Adaptive Intelligence for Materials, Energy, and Biosystems. GitHub Pages builds the Jekyll site on each push to `main`. [aimeb.org](https://aimeb.org)

## Contributing

Both maintainers can commit directly to `main`. Pull the latest changes with `git pull --ff-only`, keep each commit focused, and run `make check` before pushing. Use `make serve` to preview layout changes on a narrow screen as well as a desktop.

Use Conventional Commits for both local commits and edits made on GitHub. For example, `content: add the December seminar`, `fix(outputs): restore DOI links`, or `docs: clarify local setup`. Push finished changes with `git push origin main`. Pull requests are optional when a second pair of eyes would help.

## Local preview

With Ruby, Bundler, Python 3, and make installed, run these commands from the repository. CI uses Ruby 3.3. On a fresh Linux or WSL machine, `./scripts/setup-linux.sh` installs the build tools and gems.

```sh
make setup   # Install the Ruby gems for this checkout
make serve   # Preview at http://localhost:4000
make check   # Build, test vault privacy rules, and check internal links
```

GitHub Actions runs the same check on pushes to `main` and on pull requests. Pages publishes independently.

## Where to edit

| Content | Location |
| --- | --- |
| Research areas: focus, expertise, figure, and filters | `_data/pillars.yml` |
| Figures for the research areas (the group's own or openly licensed, credited in `_data/pillars.yml`) | `assets/img/research/` |
| Programme pages | `_programmes/*.md` (one file per programme) |
| Public project descriptions | `_data/projects.yml` |
| Consented profiles: affiliations, email, interests, photo, and bio | `_data/people.yml` |
| Fonts, colours, layout, and components (shown at `/style/`) | `assets/css/main.css`, `_data/style.yml`, `style/index.html` |
| Papers, software, and datasets, each with its preprint, code, and archive links; `featured: true` puts one on the landing page | `_data/outputs.yml` |
| News and events, newest first (peer-reviewed papers published since the launch are added automatically as Publication news; `news_publications_since` in `_config.yml`) | `_data/news.yml` |
| Labels for statuses, output types, people categories, and news categories, and the colour family of each | `_data/labels.yml` |
| Collaboration themes and their status | `_data/collaborations.yml` |
| Structures drawn in the homepage banner | `_data/structures.yml` |
| Navigation, contact details, and site settings | `_config.yml` |
| Shared templates and styles | `_layouts/`, `_includes/`, `assets/css/main.css` |

Follow the examples in the data files. Use approved public descriptions, label the status of work in progress, and distinguish members’ earlier work with `origin: prior`. Give outputs a quoted date, themes, and a public source. Programme pages cover the question, approach, evidence, people, and outputs. A programme is shown on the site only when it has a `summary`, a `lead`, and at least one project or output whose `programme` is its file name. Until then it appears in no list and its page sends visitors to the Research page.

## Homepage structure

The homepage banner draws a metal–organic framework and turns it slowly. Each visit shows a different entry from `_data/structures.yml`: MOF-5, HKUST-1, ZIF-8, UiO-66, or MIL-53(Cr). The caption links to the paper that reported the structure.

`scripts/structures/build.py` cuts each fragment from published crystal coordinates and writes `assets/structures/<id>.json`. The coordinate files come from a [pinned commit of RASPA2](https://github.com/iRASPA/RASPA2/tree/fd2398c807e0e0ec4d73c6dd9333539ffb11e98e/structures/mofs/cif) and are checked against the SHA-256 recorded for each entry. Hydrogen atoms are omitted. A linker that leaves the fragment is cut back to its carboxylate group. In ZIF-8 the rings that point out of the cage are left out.

Atom positions are those in the coordinate file, rounded to 0.01 Å. Bonds are inferred from distances, because the files list none. The rest of the drawing is schematic: `assets/js/structure-viewer.js` uses the site's colours (metals teal, oxygen orange, nitrogen blue, carbon grey) and fixed atom sizes that are not to scale, with every metal alike. The view has perspective, so nearer bonds look longer.

To add or change a structure, edit its entry in `_data/structures.yml` and its recipe in the script, run `make structures`, and commit the JSON files. The script needs Python 3 and a network connection. A new element also needs its covalent radius in the script. The drawing treats every element other than carbon, nitrogen and oxygen as a metal.

Without JavaScript the banner shows `assets/img/mof-5.webp`, a still of the MOF-5 drawing saved from the canvas. Save it again if the drawing style changes.

The model is drawn with WebGL 2 as lit spheres and rods with a depth buffer, so atoms and bonds overlap correctly from every angle. A browser without WebGL 2, or without a graphics card, draws it on a 2D canvas instead, back to front. Behind the model, `assets/js/hero-field.js` draws a lattice of dots that bends round a mouse pointer; it stays still for touch, for reduced motion and in the high-contrast setting.

## Members area

The public repository holds an encrypted vault at `assets/members/vault.json`. Members use a shared lab password to decrypt it in their browser. Keep the password and the private YAML source outside the checkout.

1. Copy `scripts/members/members.example.yml` outside the repository. Only addresses explicitly marked visible belong in the vault. The builder exports the fields used by the member pages.
2. With Python 3.9+, PyYAML, and cryptography installed, run `make members-lock FILE=~/private/members.yml`. Enter the password at the prompt. Use `make members-password` when choosing a new password.
3. Check the encrypted file with `make members-check`, then commit and push `assets/members/vault.json`.

Publishing a new vault asks members to sign in again when they next open it. Changing the password protects the new vault. Older copies in Git history still open with their original password. For a shared draft that needs revocation, manage access at the document host.

Access and recovery requests open an email to `members_admin_email` in `_config.yml`. Profile changes use the vault’s `admin_email` when supplied. Confirm the sender through an address already on record before sharing access or changing a profile.

## Publication follow-up

- Confirm the public contact mailbox and enable **Enforce HTTPS** in the repository’s Pages settings.
- Confirm programme summaries, pillar tags, project descriptions, and profile details with Mehrdad and the people named.
- Verify publication records with their publishers and add DOI, ORCID, and Zenodo links as available.
- Check keyboard navigation and colour contrast when changing the design. Submit the sitemap to Google Search Console.
