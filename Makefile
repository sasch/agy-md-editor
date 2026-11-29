.PHONY: all dev build-frontend build-backend build run clean release

all: build

dev:
	cd web && npm run dev

build-frontend:
	cd web && npm run build

build-backend:
	mkdir -p bin
	cd server && go build -o ../bin/agy-md-editor main.go

build: build-frontend build-backend

run: build
	./bin/agy-md-editor .

release: build-frontend
	mkdir -p bin
	# Build Linux 64-bit binary
	cd server && GOOS=linux GOARCH=amd64 go build -ldflags="-s -w" -o ../bin/agy-md-editor-linux-amd64 main.go
	# Build Windows 64-bit executable
	cd server && GOOS=windows GOARCH=amd64 go build -ldflags="-s -w" -o ../bin/agy-md-editor-windows-amd64.exe main.go

clean:
	rm -rf bin/ server/dist/ web/dist/
