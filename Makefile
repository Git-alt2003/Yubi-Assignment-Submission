.PHONY: run test demo lint build

run: lint test demo

lint:
	npm run lint

test:
	npm test

demo:
	npm run demo

build:
	npm run build
