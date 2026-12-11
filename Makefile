# AIMEB website — common tasks (Linux / WSL2 / macOS with Ruby installed).
# First time:  ./scripts/setup-linux.sh
.PHONY: help setup serve build check clean structures members-lock members-check members-password

help:
	@echo "make setup   install Ruby gems into vendor/bundle"
	@echo "make serve   preview at http://localhost:4000 with live rebuild"
	@echo "make build   build the production site into _site/"
	@echo "make check   build, then check internal links and HTML"
	@echo "make clean   remove build output"
	@echo "make structures   rebuild the homepage structure data from the published coordinates"
	@echo "make members-lock FILE=~/path/members.yml   lock the members data (asks for the lab password)"
	@echo "make members-check   test a password against the published members data"
	@echo "make members-password   suggest a strong new lab password"

setup:
	bundle config set --local path vendor/bundle
	bundle install

serve:
	bundle exec jekyll serve --livereload --host 127.0.0.1

build:
	JEKYLL_ENV=production bundle exec jekyll build

check: build
	python3 -B -m unittest discover -s scripts/members
	bundle exec htmlproofer ./_site --disable-external --ignore-urls "/^mailto:/"

clean:
	rm -rf _site .jekyll-cache .jekyll-metadata

structures:
	python3 -B scripts/structures/build.py

members-lock:
	@test -n "$(FILE)" || (echo "Usage: make members-lock FILE=~/path/to/members.yml" && exit 1)
	python3 scripts/members/lock.py "$(FILE)"

members-check:
	python3 scripts/members/lock.py --check

members-password:
	python3 scripts/members/lock.py --generate
