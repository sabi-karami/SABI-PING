package com.uacspoofer.mobile.ui.engines

import android.annotation.SuppressLint
import android.content.Intent
import android.webkit.CookieManager
import android.webkit.WebChromeClient
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.asPaddingValues
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.ArrowBack
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.viewinterop.AndroidView
import com.uacspoofer.mobile.engine.wireguard.ProtonVpn
import com.uacspoofer.mobile.engine.wireguard.WgSource
import com.uacspoofer.mobile.engine.wireguard.WgTunnelStore
import com.uacspoofer.mobile.ui.ToolPageBackground
import com.uacspoofer.mobile.ui.theme.UacColors
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlin.coroutines.resume
import kotlinx.coroutines.suspendCancellableCoroutine

/**
 * Proton's own sign-in page (account.protonvpn.com). The password, 2FA and captcha happen on
 * Proton's page; SABI PING only reads the session cookie it leaves, then fetches the account's
 * WireGuard servers ([ProtonVpn.sync]). Other sites open in the browser.
 */
@SuppressLint("SetJavaScriptEnabled")
@Composable
internal fun ProtonSignInScreen(onBack: () -> Unit) {
    val scope = rememberCoroutineScope()
    var webView by remember { mutableStateOf<WebView?>(null) }
    var progress by remember { mutableIntStateOf(0) }
    var message by remember { mutableStateOf("با حساب Proton خودتان وارد شوید. بعد از ورود، سرورها خودکار اضافه می‌شوند.") }
    var busy by remember { mutableStateOf(false) }
    var done by remember { mutableStateOf(false) }
    var loadError by remember { mutableStateOf<String?>(null) }
    var attempt by remember { mutableIntStateOf(0) }
    var viaTunnel by remember { mutableStateOf(false) }

    // SABI PING keeps itself out of its own VPN (the engines run inside the app), so this
    // WebView would go out directly, where Proton is filtered and the page stays white.
    // While a tunnel is up, route the page through the running engine's local SOCKS5.
    fun openPage(view: WebView) {
        loadError = null
        val connected = com.uacspoofer.mobile.core.ConnectionStateStore.state.value ==
            com.uacspoofer.mobile.core.ConnectionState.CONNECTED
        val load = { view.post { runCatching { view.stopLoading(); view.loadUrl(ProtonVpn.SIGN_IN_URL) } }; Unit }
        viaTunnel = connected && ProtonWebRoute.apply(view.context, load)
        if (!done) message = if (viaTunnel) {
            "صفحه‌ی Proton از طریق اتصال فعلی صابی پینگ باز می‌شود. بعد از ورود، سرورها خودکار اضافه می‌شوند."
        } else {
            "سایت Proton در ایران فیلتر است؛ اگر صفحه سفید ماند، اول با یک موتور دیگر (WARP، Psiphon یا Firefox VPN) وصل شوید و دوباره همین صفحه را باز کنید."
        }
        if (!viaTunnel) { ProtonWebRoute.clear(); load() }
        attempt++
    }

    DisposableEffect(Unit) { onDispose { ProtonWebRoute.clear() } }

    // A filtered page often never fails outright; it just stays empty. Check after a while.
    LaunchedEffect(attempt) {
        if (attempt == 0) return@LaunchedEffect
        delay(BLANK_CHECK_MS)
        val view = webView ?: return@LaunchedEffect
        if (done || ProtonVpn.signedIn()) return@LaunchedEffect
        view.evaluateJavascript("(document.body&&document.body.innerText||'').trim().length+(document.querySelector('input')?1000:0)") { raw ->
            val n = raw?.trim('"')?.toIntOrNull() ?: 0
            if (n == 0 && loadError == null) loadError = blankHint(viaTunnel)
        }
    }

    fun trySync(view: WebView) {
        if (busy || done || !ProtonVpn.signedIn()) return
        busy = true
        message = "ورود انجام شد؛ دریافت سرورهای WireGuard حساب شما…"
        scope.launch {
            val version = suspendCancellableCoroutine<String> { c ->
                runCatching {
                    view.evaluateJavascript("(window.SENTRY_RELEASE&&SENTRY_RELEASE.id)||''") { raw ->
                        if (c.isActive) c.resume(raw.orEmpty().trim('"').takeIf { it.matches(Regex("[0-9.]{3,20}")) }.orEmpty())
                    }
                }.onFailure { if (c.isActive) c.resume("") }
            }
            val ua = view.settings.userAgentString.orEmpty()
            val result = try {
                ProtonVpn.sync(view.context.applicationContext, version, ua)
            } catch (e: kotlinx.coroutines.CancellationException) {
                busy = false
                throw e
            } catch (e: Throwable) {
                ProtonVpn.Outcome.Failed(e.message.orEmpty().ifBlank { "network" })
            }
            message = when (val out = result) {
                is ProtonVpn.Outcome.Got -> {
                    runCatching { WgTunnelStore.get(view.context).replaceSource(WgSource.PROTON, out.tunnels) }
                    done = true
                    val countries = out.tunnels.mapNotNull { it.countryCode }.distinct().size
                    "${out.tunnels.size} سرور Proton VPN در $countries کشور اضافه شد. می‌توانید برگردید."
                }
                ProtonVpn.Outcome.NotSignedIn -> "هنوز وارد نشده‌اید."
                ProtonVpn.Outcome.Expired -> "نشست Proton منقضی شد؛ دوباره وارد شوید."
                is ProtonVpn.Outcome.Failed -> "دریافت سرورها نشد: ${out.detail.take(120)}"
            }
            busy = false
        }
    }

    ToolPageBackground(UacColors.DisconnectedBlue) {
        Column(Modifier.fillMaxSize().padding(WindowInsets.safeDrawing.asPaddingValues())) {
            Row(Modifier.fillMaxWidth().padding(horizontal = 8.dp, vertical = 6.dp), verticalAlignment = Alignment.CenterVertically) {
                IconButton(onClick = onBack) { Icon(Icons.AutoMirrored.Outlined.ArrowBack, "برگشت", tint = UacColors.TextPrimary) }
                Text("ورود به Proton VPN", color = UacColors.TextPrimary, fontSize = 18.sp, modifier = Modifier.weight(1f))
            }
            Column(Modifier.padding(horizontal = 16.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                EngineBody(message, color = if (done) UacColors.ConnectedGreen else UacColors.TextSecondary)
                if (ProtonVpn.signedIn() && !busy) {
                    EngineSecondaryButton(if (done) "دریافت دوباره" else "دریافت سرورها") { done = false; webView?.let(::trySync) }
                }
                loadError?.let { err ->
                    EngineBody(err, color = UacColors.ErrorRed)
                    EngineSecondaryButton("تلاش دوباره") { webView?.let(::openPage) }
                }
                if (progress in 1..99 || busy) LinearProgressIndicator(Modifier.fillMaxWidth())
            }
            Box(Modifier.weight(1f).padding(top = 8.dp)) {
                AndroidView(
                    factory = { context ->
                        WebView(context).apply {
                            webView = this
                            settings.javaScriptEnabled = true
                            settings.domStorageEnabled = true
                            settings.allowFileAccess = false
                            settings.allowContentAccess = false
                            CookieManager.getInstance().setAcceptCookie(true)
                            runCatching { CookieManager.getInstance().setAcceptThirdPartyCookies(this, true) }
                            webViewClient = object : WebViewClient() {
                                override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
                                    val scheme = request.url.scheme?.lowercase().orEmpty()
                                    if (scheme != "https") return true
                                    val host = request.url.host?.lowercase().orEmpty()
                                    if (PROTON_HOSTS.any { host == it || host.endsWith(".$it") }) return false
                                    runCatching { view.context.startActivity(Intent(Intent.ACTION_VIEW, request.url).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)) }
                                    return true
                                }

                                override fun onReceivedError(view: WebView, request: WebResourceRequest, error: WebResourceError) {
                                    if (!request.isForMainFrame) return
                                    loadError = "صفحه‌ی Proton باز نشد (${error.description}). " + blankHint(viaTunnel)
                                }

                                override fun onReceivedHttpError(view: WebView, request: WebResourceRequest, errorResponse: WebResourceResponse) {
                                    if (request.isForMainFrame && errorResponse.statusCode >= 500) {
                                        loadError = "سرور Proton خطای ${errorResponse.statusCode} داد؛ کمی بعد «تلاش دوباره» را بزنید."
                                    }
                                }

                                override fun onPageFinished(view: WebView, url: String?) {
                                    super.onPageFinished(view, url)
                                    runCatching { CookieManager.getInstance().flush() }
                                    val host = runCatching { android.net.Uri.parse(url).host }.getOrNull().orEmpty()
                                    if (host == ProtonVpn.DASHBOARD_HOST && url?.contains("/login") == false) trySync(view)
                                }
                            }
                            webChromeClient = object : WebChromeClient() {
                                override fun onProgressChanged(view: WebView?, newProgress: Int) { progress = newProgress }
                            }
                            openPage(this)
                        }
                    },
                    modifier = Modifier.fillMaxSize(),
                    onRelease = { view -> webView = null; runCatching { view.stopLoading(); view.destroy() } },
                )
            }
        }
    }
}

private val PROTON_HOSTS = listOf("protonvpn.com", "proton.me")
private const val BLANK_CHECK_MS = 15_000L

private fun blankHint(viaTunnel: Boolean): String =
    if (viaTunnel) {
        "صفحه از طریق اتصال فعلی هم باز نشد؛ یک موتور یا سرور دیگر را وصل کنید و «تلاش دوباره» را بزنید."
    } else {
        "سایت Proton در ایران فیلتر است. اول با یکی از موتورها (مثلاً WARP، Psiphon یا Firefox VPN) وصل شوید، بعد به همین صفحه برگردید و «تلاش دوباره» را بزنید."
    }

/** Process-wide WebView proxy (androidx.webkit) to the running engine's SOCKS5, for Proton's page. */
private object ProtonWebRoute {
    @Volatile private var active = false

    /** Points WebView at the engine's SOCKS5; [then] runs once the override is in place. */
    fun apply(context: android.content.Context, then: () -> Unit): Boolean = runCatching {
        if (!androidx.webkit.WebViewFeature.isFeatureSupported(androidx.webkit.WebViewFeature.PROXY_OVERRIDE)) return false
        val (host, port) = com.uacspoofer.mobile.vpn.LivePing.socksEndpoint(context.applicationContext)
        if (port !in 1..65_535) return false
        val h = if (host.isBlank() || host == "0.0.0.0") "127.0.0.1" else host
        val config = androidx.webkit.ProxyConfig.Builder()
            .addProxyRule("socks5://$h:$port")
            .addDirect() // a dead engine port must not strand the page
            .build()
        active = true
        androidx.webkit.ProxyController.getInstance().setProxyOverride(config, { it.run() }) { then() }
        true
    }.getOrDefault(false)

    fun clear() {
        if (!active) return
        active = false
        runCatching {
            if (androidx.webkit.WebViewFeature.isFeatureSupported(androidx.webkit.WebViewFeature.PROXY_OVERRIDE)) {
                androidx.webkit.ProxyController.getInstance().clearProxyOverride({ it.run() }, {})
            }
        }
    }
}
