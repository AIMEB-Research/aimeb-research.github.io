# Local preview and CI checks only; GitHub Pages builds the live site itself.
# On Linux, run ./scripts/setup-linux.sh once, then `make serve`.
source "https://rubygems.org"

gem "github-pages", group: :jekyll_plugins
gem "webrick"

group :test do
  gem "html-proofer", "~> 5.0"
end
