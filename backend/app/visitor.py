"""What a click says about its visitor, and nothing more: a bot or not, a kind of device, the site that sent them."""

import re
from urllib.parse import urlsplit

# "cu" + "bot" is CUBOT, a phone maker. In-app browsers (Instagram, Facebook, Pinterest) are people.
_BOT = re.compile(
    r"(?<!cu)bot|crawl|spider|preview|facebookexternalhit|whatsapp/|slack-imgproxy|meta-external", re.IGNORECASE
)
# A dotted host name. The last label starts with a letter, so an IP address is never stored.
_HOST = re.compile(r"(?:[a-z0-9_-]+\.)+[a-z][a-z0-9-]*")
_PREFIXES = ("www.", "m.", "mobile.", "l.", "lm.", "out.")
_SHORTENERS = {"t.co": "x.com", "lnkd.in": "linkedin.com"}


def is_bot(user_agent: str) -> bool:
    return _BOT.search(user_agent) is not None


def device(user_agent: str) -> str:
    agent = user_agent.lower()
    # shortcut: an iPad asking for desktop sites looks like a Mac and counts as a computer; telling them apart
    # needs a script on the page, so only revisit if the redirect ever shows one.
    if "ipad" in agent or ("android" in agent and "mobile" not in agent):
        return "tablet"
    return "phone" if "mobi" in agent or "iphone" in agent else "computer"


def source(referer: str) -> str:
    """The sending site's name, or "direct" when there is none to speak of."""
    try:
        parts = urlsplit(referer)
        host = parts.hostname or ""
    except ValueError:
        return "direct"
    if parts.scheme not in ("http", "https", "android-app"):
        return "direct"
    for prefix in _PREFIXES:
        if host.startswith(prefix) and "." in host.removeprefix(prefix):
            host = host.removeprefix(prefix)
            break
    if len(host) > 100 or not _HOST.fullmatch(host):
        return "direct"
    return _SHORTENERS.get(host, host)
