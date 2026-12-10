# AIMEB website — common tasks (Linux / WSL2 / macOS with Ruby installed).
# First time:  ./scripts/setup-linux.sh
.PHONY: help setup serve build check clean

help:
	@echo "make setup   install Ruby gems into vendor/bundle"
	@echo "make serve   preview at http://localhost:4000 with live rebuild"
	@echo "make build   build the production site into _site/"
	@echo "make check   build, then check internal links and HTML"
	@echo "make clean   remove build output"

setup:
	bundle config set --local path vendor/bundle
	bundle install

serve:
	bundle exec jekyll serve --livereload --host 127.0.0.1

build:
	JEKYLL_ENV=production bundle exec jekyll build

check: build
	bundle exec htmlproofer ./_site --disable-external --ignore-urls "/^mailto:/"

clean:
	rm -rf _site .jekyll-cache .jekyll-metadata
