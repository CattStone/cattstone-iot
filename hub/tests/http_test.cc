// Runs HttpServer over loopback and checks what it reads and sends.
//
// Closing a socket with unread data resets the connection on Linux, which can
// lose the response. So each case sends only what the server will read.
#include "http.hpp"

#include <arpa/inet.h>
#include <netinet/in.h>
#include <sys/socket.h>
#include <sys/time.h>
#include <unistd.h>

#include <algorithm>
#include <cctype>
#include <chrono>
#include <map>
#include <memory>
#include <mutex>
#include <stdexcept>
#include <string>
#include <thread>
#include <utility>
#include <vector>

#include "check.h"

namespace {

using mitty::HttpRequest;
using mitty::HttpResponse;
using mitty::HttpServer;

constexpr size_t kMaxHeadBytes = 16 * 1024;
constexpr size_t kMaxBodyBytes = 8 * 1024;
constexpr int kMaxConnections = 32;

// A server on a free port that keeps the last request it handled.
class TestServer {
 public:
  explicit TestServer(HttpResponse response = {})
      : TestServer([response](const HttpRequest&) { return response; }) {}

  explicit TestServer(mitty::HttpHandler handler) {
    std::string error;
    const bool started = server_.start(
        "127.0.0.1", 0,
        [this, handler = std::move(handler)](const HttpRequest& request) {
          {
            std::lock_guard<std::mutex> lock(mutex_);
            last_request_ = request;
            ++handled_;
          }
          return handler(request);
        },
        error);
    CHECK(started);
  }

  int port() const { return server_.port(); }

  HttpRequest last_request() {
    std::lock_guard<std::mutex> lock(mutex_);
    return last_request_;
  }

  int handled() {
    std::lock_guard<std::mutex> lock(mutex_);
    return handled_;
  }

 private:
  std::mutex mutex_;
  HttpRequest last_request_;
  int handled_ = 0;
  // Last, so it stops before the members its handler uses are destroyed.
  HttpServer server_;
};

class Client {
 public:
  explicit Client(int port) : fd_(::socket(AF_INET, SOCK_STREAM, 0)) {
    // Longer than the server's own 5 second limit.
    timeval timeout{10, 0};
    ::setsockopt(fd_, SOL_SOCKET, SO_RCVTIMEO, &timeout, sizeof timeout);
    sockaddr_in address{};
    address.sin_family = AF_INET;
    address.sin_port = htons(static_cast<uint16_t>(port));
    address.sin_addr.s_addr = htonl(INADDR_LOOPBACK);
    CHECK(::connect(fd_, reinterpret_cast<sockaddr*>(&address),
                    sizeof address) == 0);
  }
  Client(const Client&) = delete;
  Client& operator=(const Client&) = delete;
  ~Client() { ::close(fd_); }

  void Send(const std::string& data) {
    size_t sent = 0;
    while (sent < data.size()) {
      const ssize_t n =
          ::send(fd_, data.data() + sent, data.size() - sent, MSG_NOSIGNAL);
      if (n <= 0) break;
      sent += static_cast<size_t>(n);
    }
    CHECK(sent == data.size());
  }

  // Ends the request but keeps reading.
  void HalfClose() { ::shutdown(fd_, SHUT_WR); }

  std::string ReadAll() {
    std::string out;
    char chunk[4096];
    ssize_t n;
    while ((n = ::recv(fd_, chunk, sizeof chunk, 0)) > 0) {
      out.append(chunk, static_cast<size_t>(n));
    }
    CHECK(n == 0);
    return out;
  }

 private:
  int fd_;
};

struct Response {
  int status = 0;
  std::multimap<std::string, std::string> headers;  // lower-case names
  std::string body;

  // The header's value, or a marker if it is missing or repeated.
  std::string Header(const std::string& name) const {
    if (headers.count(name) != 1) {
      return "<" + std::to_string(headers.count(name)) + " values>";
    }
    return headers.find(name)->second;
  }

  bool IsError(int expected_status, const std::string& code) const {
    return status == expected_status &&
           body.find("\"code\":\"" + code + "\"") != std::string::npos;
  }
};

Response Parse(const std::string& raw) {
  Response response;
  const size_t head_end = raw.find("\r\n\r\n");
  if (raw.rfind("HTTP/1.1 ", 0) != 0 || head_end == std::string::npos) {
    return response;
  }
  response.status = std::stoi(raw.substr(9, 3));
  response.body = raw.substr(head_end + 4);
  size_t pos = raw.find("\r\n") + 2;
  while (pos < head_end) {
    const size_t end = raw.find("\r\n", pos);
    const std::string line = raw.substr(pos, end - pos);
    const size_t colon = line.find(": ");
    std::string name = line.substr(0, colon);
    std::transform(name.begin(), name.end(), name.begin(),
                   [](unsigned char c) { return std::tolower(c); });
    response.headers.emplace(name, line.substr(colon + 2));
    pos = end + 2;
  }
  return response;
}

Response Exchange(int port, const std::string& request) {
  Client client(port);
  client.Send(request);
  return Parse(client.ReadAll());
}

Response ExchangeHalfClosed(int port, const std::string& request) {
  Client client(port);
  client.Send(request);
  client.HalfClose();
  return Parse(client.ReadAll());
}

// A request head of exactly `size` bytes, blank line included.
std::string HeadOfSize(size_t size, const std::string& headers = "") {
  const std::string start = "POST / HTTP/1.1\r\n" + headers + "X-Pad: ";
  const std::string end = "\r\n\r\n";
  return start + std::string(size - start.size() - end.size(), 'a') + end;
}

std::string PostWithLength(const std::string& length,
                           const std::string& body = "") {
  return "POST / HTTP/1.1\r\nContent-Length: " + length + "\r\n\r\n" + body;
}

void TestUrlDecode() {
  CHECK(mitty::urlDecode("a%20b%2Fc%2f") == "a b/c/");
  CHECK(mitty::urlDecode("a+b%2B") == "a+b+");
  CHECK(mitty::urlDecode("%zz") == "%zz");
  CHECK(mitty::urlDecode("a%4") == "a%4");
  CHECK(mitty::urlDecode("a%") == "a%");
}

void TestParseQuery() {
  using Query = std::map<std::string, std::string>;
  CHECK(mitty::parseQuery("") == Query{});
  CHECK((mitty::parseQuery("a=1&b=x+y%2Bz") ==
         Query{{"a", "1"}, {"b", "x y+z"}}));
  CHECK((mitty::parseQuery("a=1&a=2") == Query{{"a", "2"}}));
  CHECK(
      (mitty::parseQuery("a=&b&=c") == Query{{"a", ""}, {"b", ""}, {"", "c"}}));
}

void TestInvalidBindAddress() {
  HttpServer server;
  std::string error;
  CHECK(!server.start(
      "not-an-address", 0, [](const HttpRequest&) { return HttpResponse(); },
      error));
  CHECK(error.find("not-an-address") != std::string::npos);
}

void TestRequestReachesHandler() {
  TestServer server;
  const Response response =
      Exchange(server.port(),
               "PUT /a%20b+c?x=1+2&y=%20 HTTP/1.1\r\nX-Mixed-Case: \t Some "
               "Value \t\r\nX-Blank:  \r\n"
               "Content-Length: 5 \r\n\r\nhello and more");
  CHECK(response.status == 200);
  const HttpRequest request = server.last_request();
  CHECK(request.method == "PUT");
  CHECK(request.path == "/a b+c");
  CHECK(request.query == "x=1+2&y=%20");
  CHECK(request.header("x-mixed-case") == "Some Value");
  CHECK(request.headers.count("x-blank") == 1);
  CHECK(request.header("x-blank").empty());
  CHECK(request.body == "hello");
}

void TestResponse() {
  HttpResponse reply;
  reply.status = 201;
  reply.body = "{\"ok\":true}";
  reply.headers["X-Extra"] = "yes";
  TestServer server(reply);
  const Response response = Exchange(server.port(), "GET / HTTP/1.1\r\n\r\n");
  CHECK(response.status == 201);
  CHECK(response.body == reply.body);
  CHECK(response.Header("content-type") == "application/json");
  CHECK(response.Header("content-length") == std::to_string(reply.body.size()));
  CHECK(response.Header("connection") == "close");
  CHECK(response.Header("x-content-type-options") == "nosniff");
  CHECK(response.Header("cache-control") == "no-store");
  CHECK(response.Header("x-extra") == "yes");
}

void TestHandlerSetsCacheControl() {
  HttpResponse reply;
  reply.headers["Cache-Control"] = "max-age=60";
  TestServer server(reply);
  const Response response = Exchange(server.port(), "GET / HTTP/1.1\r\n\r\n");
  CHECK(response.Header("cache-control") == "max-age=60");
}

void TestHead() {
  HttpResponse reply;
  reply.body = "hello";
  TestServer server(reply);
  const Response response = Exchange(server.port(), "HEAD / HTTP/1.1\r\n\r\n");
  CHECK(response.status == 200);
  CHECK(response.Header("content-length") == "5");
  CHECK(response.body.empty());
}

void TestMalformedRequests() {
  TestServer server;
  for (const char* line : {"GET", "GET /"}) {
    CHECK(Exchange(server.port(), std::string(line) + "\r\n\r\n")
              .IsError(400, "bad_request"));
  }
  CHECK(Exchange(server.port(),
                 "POST / HTTP/1.1\r\nTransfer-Encoding: chunked\r\n\r\n")
            .IsError(400, "bad_request"));
  for (const char* length : {"abc", "5x", "-1", "+5", "5, 5", ""}) {
    CHECK(Exchange(server.port(), PostWithLength(length))
              .IsError(400, "bad_request"));
  }
  CHECK(server.handled() == 0);
}

void TestHeadLimit() {
  TestServer server;
  CHECK(Exchange(server.port(), HeadOfSize(kMaxHeadBytes)).status == 200);
  CHECK(Exchange(server.port(), HeadOfSize(kMaxHeadBytes + 1))
            .IsError(431, "headers_too_large"));
  CHECK(server.handled() == 1);
}

void TestBodyLimit() {
  TestServer server;
  const std::string body(kMaxBodyBytes, 'b');
  CHECK(Exchange(server.port(),
                 PostWithLength(std::to_string(kMaxBodyBytes), body))
            .status == 200);
  CHECK(server.last_request().body == body);
  CHECK(
      Exchange(server.port(), PostWithLength(std::to_string(kMaxBodyBytes + 1)))
          .IsError(413, "body_too_large"));
  CHECK(Exchange(server.port(), PostWithLength("99999999999999999999"))
            .IsError(413, "body_too_large"));
  CHECK(server.handled() == 1);
}

void TestUnfinishedRequests() {
  TestServer server;
  CHECK(ExchangeHalfClosed(server.port(), "GET / HTTP/1.1\r\nX-A: 1")
            .IsError(408, "timeout"));
  CHECK(ExchangeHalfClosed(server.port(), PostWithLength("5", "hel"))
            .IsError(408, "timeout"));
  Client silent(server.port());
  silent.HalfClose();
  CHECK(silent.ReadAll().empty());
  CHECK(server.handled() == 0);
}

void TestHandlerThrows() {
  TestServer server([](const HttpRequest&) -> HttpResponse {
    throw std::runtime_error("handler failed");
  });
  CHECK(Exchange(server.port(), "GET / HTTP/1.1\r\n\r\n")
            .IsError(500, "internal_error"));
}

void TestTooManyConnections() {
  TestServer server;
  // The server accepts in order, so these hold every slot before the next one.
  std::vector<std::unique_ptr<Client>> idle;
  for (int i = 0; i < kMaxConnections; ++i) {
    idle.push_back(std::make_unique<Client>(server.port()));
  }
  Client extra(server.port());
  CHECK(Parse(extra.ReadAll()).IsError(503, "busy"));
}

void TestHandlerHeaderNamesIgnoreCase() {
  HttpResponse reply;
  reply.headers["cache-control"] = "max-age=60";
  reply.headers["content-length"] = "99";
  TestServer server(reply);
  const Response response = Exchange(server.port(), "GET / HTTP/1.1\r\n\r\n");
  CHECK(response.Header("cache-control") == "max-age=60");
  CHECK(response.Header("content-length") == "0");
}

// Sends the second part once the server has had time to read the first.
Response ExchangeInTwo(int port, const std::string& first,
                       const std::string& second) {
  Client client(port);
  client.Send(first);
  std::this_thread::sleep_for(std::chrono::milliseconds(200));
  client.Send(second);
  return Parse(client.ReadAll());
}

void TestHeadLimitLeavesOutBody() {
  TestServer server;
  const std::string body(1000, 'b');
  const std::string head =
      HeadOfSize(kMaxHeadBytes, "Content-Length: 1000\r\n");
  // The end of the head and the body arrive in one read.
  const size_t split = head.size() - 1;
  CHECK(ExchangeInTwo(server.port(), head.substr(0, split),
                      head.substr(split) + body)
            .status == 200);
  CHECK(server.last_request().body == body);
}

void TestBodyLimitLeavesOutExtraBytes() {
  TestServer server;
  const std::string body(8100, 'b');
  CHECK(ExchangeInTwo(server.port(), PostWithLength("8100", body.substr(100)),
                      body.substr(0, 100) + std::string(1000, 'x'))
            .status == 200);
  CHECK(server.last_request().body == body);
}

void TestRepeatedHeaders() {
  TestServer server;
  CHECK(Exchange(server.port(),
                 "GET / HTTP/1.1\r\nX-List: a\r\nx-list: b\r\n\r\n")
            .status == 200);
  CHECK(server.last_request().header("x-list") == "a, b");
  // Joined values are not a valid length, even when they agree.
  const std::string start = "POST / HTTP/1.1\r\nContent-Length: 5\r\n";
  for (const char* length : {"0", "5"}) {
    CHECK(Exchange(server.port(),
                   start + "Content-Length: " + length + "\r\n\r\n")
              .IsError(400, "bad_request"));
  }
  // An empty value does not hide an earlier one.
  CHECK(Exchange(server.port(),
                 "POST / HTTP/1.1\r\nTransfer-Encoding: chunked\r\n"
                 "Transfer-Encoding:\r\n\r\n")
            .IsError(400, "bad_request"));
  CHECK(server.handled() == 1);
}

}  // namespace

int main() {
  using mitty_check::Run;
  Run("percent escapes decode", TestUrlDecode);
  Run("queries parse", TestParseQuery);
  Run("an invalid bind address is refused", TestInvalidBindAddress);
  Run("a request reaches the handler", TestRequestReachesHandler);
  Run("a response carries the standard headers", TestResponse);
  Run("a handler can set Cache-Control", TestHandlerSetsCacheControl);
  Run("response header names ignore case", TestHandlerHeaderNamesIgnoreCase);
  Run("HEAD gets no body", TestHead);
  Run("malformed requests are refused", TestMalformedRequests);
  Run("repeated headers are joined", TestRepeatedHeaders);
  Run("the head is limited to 16 KiB", TestHeadLimit);
  Run("the body is limited to 8 KiB", TestBodyLimit);
  Run("the head limit leaves out the body", TestHeadLimitLeavesOutBody);
  Run("the body limit leaves out extra bytes",
      TestBodyLimitLeavesOutExtraBytes);
  Run("unfinished requests time out", TestUnfinishedRequests);
  Run("a handler that throws gives 500", TestHandlerThrows);
  Run("a busy server refuses connections", TestTooManyConnections);
  return mitty_check::Finish();
}
