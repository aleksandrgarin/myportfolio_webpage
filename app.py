import base64
import hashlib
import json
import os
import secrets
import time
from urllib.error import URLError
from urllib.parse import urlencode
from urllib.request import Request, urlopen

from flask import Flask, abort, redirect, render_template, request, session, url_for

app = Flask(__name__, instance_relative_config=True)
app.config.from_mapping(
    YANDEX_CLIENT_ID="",
    YANDEX_CLIENT_SECRET="",
    YANDEX_REDIRECT_URI="http://127.0.0.1:5000/auth/yandex/callback",
    SESSION_COOKIE_HTTPONLY=True,
    SESSION_COOKIE_SAMESITE="Lax",
)
app.config.from_pyfile("config.py", silent=True)
for setting in ("SECRET_KEY", "YANDEX_CLIENT_ID", "YANDEX_CLIENT_SECRET", "YANDEX_REDIRECT_URI"):
    if setting in os.environ:
        app.config[setting] = os.environ[setting]

if os.environ.get("RENDER") == "true":
    app.config["SESSION_COOKIE_SECURE"] = True

if not app.config.get("SECRET_KEY"):
    raise RuntimeError("Set SECRET_KEY in the environment or instance/config.py")


@app.route("/")
def home():
    return render_template("index.html")


@app.route("/magic")
def magic():
    if "user" not in session:
        return redirect(url_for("yandex_login"))
    return render_template("magic.html", user=session["user"])


@app.route("/login")
def login():
    if "user" in session:
        return redirect(url_for("magic"))
    return redirect(url_for("yandex_login"))


@app.route("/auth/yandex")
def yandex_login():
    if "user" in session:
        return redirect(url_for("magic"))
    if not app.config["YANDEX_CLIENT_ID"] or not app.config["YANDEX_CLIENT_SECRET"]:
        return render_template(
            "login.html", error="Вход ещё настраивается. Попробуйте позже."
        ), 503

    verifier = secrets.token_urlsafe(48)
    state = secrets.token_urlsafe(32)
    session["oauth"] = {"state": state, "verifier": verifier, "created": time.time()}
    challenge = base64.urlsafe_b64encode(
        hashlib.sha256(verifier.encode("ascii")).digest()
    ).rstrip(b"=").decode("ascii")
    parameters = urlencode({
        "response_type": "code",
        "client_id": app.config["YANDEX_CLIENT_ID"],
        "redirect_uri": app.config["YANDEX_REDIRECT_URI"],
        "scope": "login:info",
        "force_confirm": "yes",
        "state": state,
        "code_challenge": challenge,
        "code_challenge_method": "S256",
    })
    return redirect(f"https://oauth.yandex.ru/authorize?{parameters}")


@app.route("/auth/yandex/callback")
def yandex_callback():
    pending = session.pop("oauth", None)
    state = request.args.get("state", "")
    if (
        not pending
        or not state.isascii()
        or not secrets.compare_digest(pending["state"], state)
        or time.time() - pending["created"] > 600
    ):
        return render_template(
            "login.html", error="Попытка входа устарела. Начните вход заново."
        ), 400
    if request.args.get("error"):
        return render_template(
            "login.html", error="Вход отменён. Можно попробовать ещё раз."
        ), 400
    code = request.args.get("code")
    if not code:
        return render_template(
            "login.html", error="Яндекс не прислал код входа. Попробуйте ещё раз."
        ), 400

    try:
        token_request = Request(
            "https://oauth.yandex.ru/token",
            data=urlencode({
                "grant_type": "authorization_code",
                "code": code,
                "client_id": app.config["YANDEX_CLIENT_ID"],
                "client_secret": app.config["YANDEX_CLIENT_SECRET"],
                "redirect_uri": app.config["YANDEX_REDIRECT_URI"],
                "code_verifier": pending["verifier"],
            }).encode("ascii"),
            headers={"Content-Type": "application/x-www-form-urlencoded"},
        )
        with urlopen(token_request, timeout=10) as response:
            token = json.load(response)["access_token"]
        profile_request = Request(
            "https://login.yandex.ru/info?format=json",
            headers={"Authorization": f"OAuth {token}"},
        )
        with urlopen(profile_request, timeout=10) as response:
            profile = json.load(response)
        user = {
            "id": profile["id"],
            "name": profile.get("first_name") or profile.get("display_name")
                    or profile["login"],
        }
        if not user["id"] or not user["name"]:
            raise ValueError("Missing user identity")
    except (URLError, OSError, ValueError, KeyError, TypeError):
        return render_template(
            "login.html", error="Не удалось завершить вход через Яндекс. Попробуйте ещё раз."
        ), 502

    session.clear()
    session["user"] = user
    session["logout_token"] = secrets.token_urlsafe(32)
    return redirect(url_for("magic"))


@app.route("/logout", methods=["POST"])
def logout():
    token = request.form.get("token", "")
    if not token.isascii() or not secrets.compare_digest(
        session.get("logout_token", ""), token
    ) or not token:
        abort(400)
    session.clear()
    return redirect(url_for("yandex_login"), code=303)
