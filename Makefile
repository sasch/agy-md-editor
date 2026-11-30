.PHONY: all dev build build-linux build-windows run

all: build

dev:
	wails dev

build-linux:
	wails build -tags webkit2_41

build-windows:
	wails build -platform windows/amd64

build: build-linux

run: build-linux
	./build/bin/agy-md-editor
