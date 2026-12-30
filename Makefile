# MDWN build, test and packaging. `make help` lists the targets.

APP_NAME := MDWN
VERSION  := $(shell plutil -extract info.productVersion raw wails.json)
ARCH     ?= arm64
APP      := build/bin/$(APP_NAME).app
ZIP      := $(APP_NAME)-$(VERSION)-$(ARCH).zip
INSTALL  ?= /Applications/$(APP_NAME).app
CLI_LINK ?= $(HOME)/.local/bin/mdwn
WAILS    ?= $(or $(shell command -v wails),$(shell go env GOPATH)/bin/wails)
# "-" signs ad hoc. With a Developer ID, such as "Developer ID Application", the
# app is signed the way notarization asks for.
CODESIGN_ID ?= -
SIGN_FLAGS = $(if $(filter-out -,$(CODESIGN_ID)),--options runtime --timestamp)
# What `xcrun notarytool store-credentials` was told to call the login.
NOTARY_PROFILE ?= hgwk
RUNNING   = pgrep -f "^$(INSTALL)/Contents/MacOS/$(APP_NAME)" >/dev/null

.DEFAULT_GOAL := help
.PHONY: help deps test notices notices-check app release-zip notarized-zip install install-cli

help: ## List the targets
	@grep -E '^[a-z-]+:.*## ' $(MAKEFILE_LIST) | awk -F':.*## ' '{printf "  %-14s %s\n", $$1, $$2}'

deps: ## Install the frontend's packages and the Wails version go.mod names
	npm --prefix frontend ci
	go install github.com/wailsapp/wails/v2/cmd/wails@$$(go list -m -f '{{.Version}}' github.com/wailsapp/wails/v2)

test: ## Run every check: formatting, vet, Go and frontend tests
	@unformatted=$$(gofmt -l *.go internal); if [ -n "$$unformatted" ]; then echo "gofmt: $$unformatted"; exit 1; fi
	npm --prefix frontend run build # the Go package embeds what this writes
	go vet ./...
	go test ./...
	go test -race ./internal/...
	npm --prefix frontend test

notices: ## Write THIRD_PARTY_NOTICES.md from what the app is built of
	node scripts/third-party-notices.mjs

notices-check: ## Fail when THIRD_PARTY_NOTICES.md is out of date
	node scripts/third-party-notices.mjs --check

app: ## Build and sign build/bin/MDWN.app (ARCH=universal for Intel too)
	$(WAILS) build -clean -trimpath -platform darwin/$(ARCH)
	cp THIRD_PARTY_NOTICES.md $(wildcard LICENSE) $(APP)/Contents/Resources/
	codesign --force $(SIGN_FLAGS) --sign "$(CODESIGN_ID)" $(APP)
	codesign --verify --strict --deep $(APP)

release-zip: notices-check app ## Package the app into dist/ with its SHA-256
	mkdir -p dist
	rm -f dist/$(ZIP) dist/$(ZIP).sha256
	ditto -c -k --sequesterRsrc --keepParent $(APP) dist/$(ZIP)
	cd dist && shasum -a 256 $(ZIP) > $(ZIP).sha256 && cat $(ZIP).sha256

# Apple is sent the zip and keeps its answer; the ticket goes into the app, so it
# opens offline too, and the app is zipped again with it.
notarized-zip: ## The same, notarized by Apple (needs CODESIGN_ID and a stored login)
	@if [ "$(CODESIGN_ID)" = "-" ]; then echo 'Set CODESIGN_ID="Developer ID Application".'; exit 1; fi
	$(MAKE) release-zip
	xcrun notarytool submit dist/$(ZIP) --keychain-profile "$(NOTARY_PROFILE)" --wait --timeout 30m
	xcrun stapler staple $(APP)
	spctl --assess --type execute --verbose $(APP)
	rm -f dist/$(ZIP)
	ditto -c -k --sequesterRsrc --keepParent $(APP) dist/$(ZIP)
	cd dist && shasum -a 256 $(ZIP) > $(ZIP).sha256 && cat $(ZIP).sha256

# Never quits the app: it may be holding edits that are not saved, and asks
# about them only when the reader quits it.
install: ## Build, then replace /Applications/MDWN.app (quit MDWN first)
	@if $(RUNNING); then echo "MDWN is running. Quit it (Cmd+Q), then run make install again."; exit 1; fi
	$(MAKE) app
	rm -rf "$(INSTALL).new"
	cp -R $(APP) "$(INSTALL).new"
	@if $(RUNNING); then rm -rf "$(INSTALL).new"; echo "MDWN was opened meanwhile. Quit it, then run make install again."; exit 1; fi
	rm -rf "$(INSTALL)"
	mv "$(INSTALL).new" "$(INSTALL)"

install-cli: ## Link ~/.local/bin/mdwn to the installed app
	@test -x "$(INSTALL)/Contents/MacOS/$(APP_NAME)" || { echo "$(INSTALL) is not there. Run make install first."; exit 1; }
	@if [ -e "$(CLI_LINK)" ] && [ ! -L "$(CLI_LINK)" ]; then echo "$(CLI_LINK) is a file of its own, and was left as it is."; exit 1; fi
	mkdir -p "$(dir $(CLI_LINK))"
	ln -sfn "$(INSTALL)/Contents/MacOS/$(APP_NAME)" "$(CLI_LINK)"
