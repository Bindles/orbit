// Orbit desktop: a native window around the same app, using the WebView2 runtime
// that already ships with Windows 10/11. No bundled browser, no Node, no Electron.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use tao::dpi::LogicalSize;
use tao::event::{Event, WindowEvent};
use tao::event_loop::{ControlFlow, EventLoop};
use tao::window::WindowBuilder;
use wry::WebViewBuilder;

/// Production origin. Pass a URL as the first argument to point elsewhere,
/// e.g. `orbit.exe http://127.0.0.1:8787` while developing.
const DEFAULT_URL: &str = "https://orbit-1e0esj.freebuff.site";
const LOCAL_URL: &str = "http://127.0.0.1:8787";

/// True when the local Orbit dev server is answering, so the desktop shell is
/// useful on this machine before the hosted site is live.
fn local_dev_running() -> bool {
    use std::net::{TcpStream, ToSocketAddrs};
    use std::time::Duration;
    let Ok(mut addrs) = LOCAL_URL.trim_start_matches("http://").to_socket_addrs() else {
        return false;
    };
    match addrs.next() {
        Some(addr) => TcpStream::connect_timeout(&addr, Duration::from_millis(200)).is_ok(),
        None => false,
    }
}

/// Mark the WebView URL so the client knows this is already the installed
/// Windows app, not a browser tab that can show an install prompt.
fn desktop_url(mut url: String) -> String {
    if url.contains("app=desktop") {
        return url;
    }
    let hash = url.find('#').map(|i| url.split_off(i));
    let separator = if url.contains('?') { '&' } else { '?' };
    format!("{url}{separator}app=desktop{}", hash.unwrap_or_default())
}

fn main() -> wry::Result<()> {
    let url = std::env::args()
        .nth(1)
        .filter(|a| a.starts_with("http"))
        .unwrap_or_else(|| {
            if local_dev_running() {
                LOCAL_URL.to_string()
            } else {
                DEFAULT_URL.to_string()
            }
        });
    let url = desktop_url(url);

    let event_loop = EventLoop::new();
    let window = WindowBuilder::new()
        .with_title("Orbit Preview")
        .with_inner_size(LogicalSize::new(470.0, 880.0))
        .with_min_inner_size(LogicalSize::new(360.0, 560.0))
        .build(&event_loop)
        .expect("could not create the Orbit window");

    let _webview = WebViewBuilder::new().with_url(url).build(&window)?;

    event_loop.run(move |event, _, control_flow| {
        *control_flow = ControlFlow::Wait;
        if let Event::WindowEvent {
            event: WindowEvent::CloseRequested,
            ..
        } = event
        {
            *control_flow = ControlFlow::Exit;
        }
    });
}
