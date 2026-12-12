#include "static_site.hpp"

#include <algorithm>
#include <cctype>
#include <fstream>
#include <map>
#include <optional>
#include <sstream>
#include <system_error>

namespace fs = std::filesystem;

namespace mitty {

namespace {

std::string toLower(std::string s) {
  std::transform(s.begin(), s.end(), s.begin(),
                 [](unsigned char c) { return std::tolower(c); });
  return s;
}

const char* mimeFor(const std::string& ext) {
  static const std::map<std::string, const char*> types = {
      {".html", "text/html; charset=utf-8"},
      {".js", "text/javascript; charset=utf-8"},
      {".mjs", "text/javascript; charset=utf-8"},
      {".css", "text/css; charset=utf-8"},
      {".json", "application/json"},
      {".map", "application/json"},
      {".webmanifest", "application/manifest+json"},
      {".svg", "image/svg+xml"},
      {".png", "image/png"},
      {".jpg", "image/jpeg"},
      {".jpeg", "image/jpeg"},
      {".gif", "image/gif"},
      {".webp", "image/webp"},
      {".ico", "image/x-icon"},
      {".woff2", "font/woff2"},
      {".woff", "font/woff"},
      {".ttf", "font/ttf"},
      {".txt", "text/plain; charset=utf-8"},
  };
  auto it = types.find(ext);
  return it == types.end() ? "application/octet-stream" : it->second;
}

HttpResponse textError(int status, const std::string& message) {
  HttpResponse r;
  r.status = status;
  r.contentType = "text/plain; charset=utf-8";
  r.body = message + "\n";
  return r;
}

void addSecurityHeaders(HttpResponse& r) {
  r.headers["Content-Security-Policy"] =
      "default-src 'self'; "
      "script-src 'self'; "
      "style-src 'self' 'unsafe-inline'; "
      "img-src 'self' data:; "
      "font-src 'self' data:; "
      "connect-src 'self'; "
      "object-src 'none'; "
      "base-uri 'none'; "
      "frame-ancestors 'none'";
  r.headers["X-Frame-Options"] = "DENY";
  r.headers["Referrer-Policy"] = "no-referrer";
}

// Whether an Accept-Encoding value lists gzip with a nonzero weight.
bool acceptsGzip(const std::string& acceptEncoding) {
  auto trim = [](std::string s) {
    const char* space = " \t";
    size_t start = s.find_first_not_of(space);
    if (start == std::string::npos) return std::string();
    return s.substr(start, s.find_last_not_of(space) - start + 1);
  };
  std::stringstream items(toLower(acceptEncoding));
  std::string item;
  while (std::getline(items, item, ',')) {
    std::stringstream parts(item);
    std::string coding;
    std::getline(parts, coding, ';');
    if (trim(coding) != "gzip") continue;
    std::string param;
    while (std::getline(parts, param, ';')) {
      param = trim(param);
      if (param.size() > 2 && param[0] == 'q' && param[1] == '=' &&
          param.find_first_not_of("0.", 2) == std::string::npos)
        return false;
    }
    return true;
  }
  return false;
}

}  // namespace

StaticSite::StaticSite(const std::string& rootDir) {
  std::error_code ec;
  root_ = fs::canonical(rootDir, ec);
  if (ec || !fs::is_directory(root_)) {
    error_ = "Dashboard folder not found: " + rootDir;
    return;
  }
  if (!fs::is_regular_file(root_ / "index.html")) {
    error_ = "No index.html in " + root_.string() +
             ". Build the dashboard first (see README).";
  }
}

HttpResponse StaticSite::handle(const HttpRequest& req) const {
  if (req.method != "GET" && req.method != "HEAD") {
    HttpResponse r = textError(405, "Use GET.");
    r.headers["Allow"] = "GET, HEAD";
    return r;
  }

  const std::string& path = req.path;
  if (path.empty() || path[0] != '/' || path.find('\0') != std::string::npos ||
      path.find('\\') != std::string::npos)
    return textError(400, "Bad path.");

  // Split into segments and reject any "." or ".." so requests cannot leave the
  // dashboard folder.
  fs::path relative;
  std::string lastSegment;
  std::stringstream ss(path);
  std::string seg;
  while (std::getline(ss, seg, '/')) {
    if (seg.empty()) continue;
    if (seg == "." || seg == "..") return textError(400, "Bad path.");
    relative /= seg;
    lastSegment = seg;
  }
  if (relative.empty()) relative = "index.html";

  // Returns the path of root_/rel if it resolves, after following any
  // symlinks, to a regular file inside the root that is small enough to serve.
  auto find = [&](const fs::path& rel) -> std::optional<fs::path> {
    std::error_code ec;
    fs::path candidate = fs::weakly_canonical(root_ / rel, ec);
    if (ec) return std::nullopt;
    auto mismatch = std::mismatch(root_.begin(), root_.end(), candidate.begin(),
                                  candidate.end());
    if (mismatch.first != root_.end()) return std::nullopt;
    if (!fs::is_regular_file(candidate, ec) || ec) return std::nullopt;
    uintmax_t size = fs::file_size(candidate, ec);
    if (ec || size > kMaxFileBytes) return std::nullopt;
    return candidate;
  };
  auto read = [](const fs::path& file) -> std::optional<std::string> {
    std::ifstream in(file, std::ios::binary);
    if (!in) return std::nullopt;
    std::ostringstream buf;
    buf << in.rdbuf();
    return buf.str();
  };

  std::optional<fs::path> file = find(relative);
  if (!file) {
    // Paths without a file extension are treated as dashboard routes and
    // get index.html.
    if (lastSegment.find('.') != std::string::npos)
      return textError(404, "Not found.");
    relative = "index.html";
    file = find(relative);
    if (!file) return textError(404, "Not found.");
  }

  HttpResponse res;
  res.status = 200;
  res.contentType = mimeFor(toLower(relative.extension().string()));

  // The dashboard build writes a gzipped copy next to each JS, CSS and HTML
  // file. Vary goes on both encodings so a cache never hands the gzipped copy
  // to a client that did not ask for it.
  if (std::optional<fs::path> gz = find(relative.string() + ".gz")) {
    res.headers["Vary"] = "Accept-Encoding";
    if (acceptsGzip(req.header("accept-encoding"))) {
      res.headers["Content-Encoding"] = "gzip";
      file = gz;
    }
  }
  std::optional<std::string> body = read(*file);
  if (!body) return textError(404, "Not found.");
  res.body = std::move(*body);

  // A route that fell back to index.html no longer starts with "assets".
  if (*relative.begin() == "assets") {
    res.headers["Cache-Control"] =
        "public, max-age=31536000, immutable";  // Vite file names include a
                                                // hash
  } else {
    res.headers["Cache-Control"] = "no-cache";
  }
  addSecurityHeaders(res);
  return res;
}

}  // namespace mitty
