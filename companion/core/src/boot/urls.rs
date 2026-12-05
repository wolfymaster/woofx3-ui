//! The browser source URLs after the engine moved its browser source port.

use std::net::{Ipv4Addr, Ipv6Addr};

use url::{Host, Url};

/// `urls` with the port of each one served on this computer at `old_port`
/// replaced by `new_port`, one for each, in order. Scheme, host, path and
/// query (the source's key with it) stay. A URL on another host or port, or
/// one that does not parse, is returned as given.
pub fn compute_new_source_urls(urls: &[String], old_port: u16, new_port: u16) -> Vec<String> {
    urls.iter()
        .map(|raw| move_port(raw, old_port, new_port).unwrap_or_else(|| raw.clone()))
        .collect()
}

fn move_port(raw: &str, old_port: u16, new_port: u16) -> Option<String> {
    let mut url = Url::parse(raw).ok()?;
    if !is_loopback(url.host()?) || url.port_or_known_default()? != old_port {
        return None;
    }
    url.set_port(Some(new_port)).ok()?;
    Some(url.into())
}

/// Browser sources reach the engine on this computer, by any of its
/// loopback names.
fn is_loopback(host: Host<&str>) -> bool {
    match host {
        Host::Domain(domain) => domain.eq_ignore_ascii_case("localhost"),
        Host::Ipv4(address) => address == Ipv4Addr::LOCALHOST,
        Host::Ipv6(address) => address == Ipv6Addr::LOCALHOST,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_compute_new_source_urls_moves_only_this_computers_old_port() {
        let cases = [
            (
                "IPv4 loopback with the key",
                "http://127.0.0.1:9101/browser-source/abc?key=k3y&theme=dark",
                "http://127.0.0.1:43211/browser-source/abc?key=k3y&theme=dark",
            ),
            (
                "localhost",
                "http://localhost:9101/overlay#main",
                "http://localhost:43211/overlay#main",
            ),
            (
                "localhost in capitals",
                "http://LOCALHOST:9101/overlay",
                "http://localhost:43211/overlay",
            ),
            (
                "IPv6 loopback",
                "http://[::1]:9101/overlay?key=k",
                "http://[::1]:43211/overlay?key=k",
            ),
            (
                "secure scheme kept",
                "https://127.0.0.1:9101/overlay",
                "https://127.0.0.1:43211/overlay",
            ),
            (
                "another port",
                "http://127.0.0.1:9102/overlay",
                "http://127.0.0.1:9102/overlay",
            ),
            (
                "no port, so the default 80",
                "http://127.0.0.1/overlay",
                "http://127.0.0.1/overlay",
            ),
            (
                "another host on the old port",
                "http://192.168.1.20:9101/overlay?key=k",
                "http://192.168.1.20:9101/overlay?key=k",
            ),
            (
                "a public host on the old port",
                "https://example.com:9101/overlay",
                "https://example.com:9101/overlay",
            ),
            (
                "another IPv6 host",
                "http://[fe80::1]:9101/overlay",
                "http://[fe80::1]:9101/overlay",
            ),
            (
                "not a URL",
                "127.0.0.1:9101/overlay",
                "127.0.0.1:9101/overlay",
            ),
        ];
        let urls: Vec<String> = cases.iter().map(|(_, url, _)| url.to_string()).collect();
        let moved = compute_new_source_urls(&urls, 9101, 43211);
        assert_eq!(moved.len(), cases.len());
        for ((case, _, expected), moved) in cases.iter().zip(moved) {
            assert_eq!(moved, *expected, "{case}");
        }
    }

    #[test]
    fn test_compute_new_source_urls_moves_a_default_port() {
        let moved =
            compute_new_source_urls(&["http://localhost/overlay?key=k".to_string()], 80, 43211);
        assert_eq!(moved, ["http://localhost:43211/overlay?key=k"]);
    }

    #[test]
    fn test_compute_new_source_urls_of_none_is_none() {
        assert!(compute_new_source_urls(&[], 9101, 43211).is_empty());
    }
}
