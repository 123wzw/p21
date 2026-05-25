package main

import (
	"flag"
	"log"
	"net/http"
	"os"
	"path/filepath"
	"time"
)

func main() {
	var (
		dir  = flag.String("dir", "./frontend/dist", "静态文件目录")
		addr = flag.String("addr", ":8080", "监听地址")
	)
	flag.Parse()

	abs, err := filepath.Abs(*dir)
	if err != nil {
		log.Fatalf("无法解析目录: %v", err)
	}
	if _, err := os.Stat(abs); err != nil {
		log.Fatalf("目录不存在: %s (%v)", abs, err)
	}

	fs := http.FileServer(http.Dir(abs))
	mux := http.NewServeMux()
	mux.HandleFunc("/", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "no-cache")
		if r.URL.Path == "/" {
			r.URL.Path = "/index.html"
		}
		fs.ServeHTTP(w, r)
	})

	srv := &http.Server{
		Addr:         *addr,
		Handler:      withLogging(mux),
		ReadTimeout:  15 * time.Second,
		WriteTimeout: 15 * time.Second,
		IdleTimeout:  60 * time.Second,
	}

	log.Printf("静态文件服务器启动: http://localhost%s  目录: %s", *addr, abs)
	if err := srv.ListenAndServe(); err != nil {
		log.Fatalf("服务器退出: %v", err)
	}
}

func withLogging(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		start := time.Now()
		next.ServeHTTP(w, r)
		log.Printf("%s %s %s", r.Method, r.URL.Path, time.Since(start))
	})
}
