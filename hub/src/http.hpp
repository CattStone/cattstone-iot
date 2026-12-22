#pragma once
// Minimal blocking HTTP/1.1 server (one thread per connection, "Connection:
// close"). Enough for a local dashboard API. It does not do TLS: put the hub
// behind TLS before LAN use.
#include <strings.h>

#include <atomic>
#include <functional>
#include <map>
#include <string>
#include <thread>

namespace mitty {

struct HttpRequest {
  std::string method, path, query, body;
  // Names are lower-case. A repeated header's values are joined with ", ".
  std::map<std::string, std::string> headers;
  std::string header(const std::string& lowerName) const {
    auto it = headers.find(lowerName);
    return it == headers.end() ? std::string() : it->second;
  }
};

struct HeaderNameLess {
  bool operator()(const std::string& a, const std::string& b) const {
    return ::strcasecmp(a.c_str(), b.c_str()) < 0;
  }
};

struct HttpResponse {
  int status = 200;
  std::string body;
  std::string contentType = "application/json";
  // A Cache-Control entry here replaces the default "no-store". The server sets
  // the other standard headers itself.
  std::map<std::string, std::string, HeaderNameLess> headers;
};

using HttpHandler = std::function<HttpResponse(const HttpRequest&)>;

class HttpServer {
 public:
  ~HttpServer() { stop(); }

  // Returns false (with a message in error) if the socket cannot be opened.
  bool start(const std::string& bindAddress, int port, HttpHandler handler,
             std::string& error);
  void stop();
  int port() const { return port_; }

 private:
  void acceptLoop();
  void serve(int fd);

  HttpHandler handler_;
  int listenFd_ = -1;
  int port_ = 0;
  std::atomic<bool> running_{false};
  std::atomic<int> active_{0};
  std::thread acceptThread_;

  static constexpr size_t kMaxHeaderBytes = 16 * 1024;
  static constexpr size_t kMaxBodyBytes = 8 * 1024;
  static constexpr int kMaxConnections = 32;
};

// Decodes percent escapes and leaves a plus sign alone.
std::string urlDecode(const std::string& s);
std::map<std::string, std::string> parseQuery(const std::string& query);
// Removes spaces and tabs from both ends.
std::string trim(const std::string& s);

}  // namespace mitty
