package com.uacspoofer.mobile.ui.shell

import android.net.Uri
import android.provider.OpenableColumns
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.BasicText
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.AccountCircle
import androidx.compose.material.icons.outlined.DataUsage
import androidx.compose.material.icons.outlined.Delete
import androidx.compose.material.icons.outlined.Description
import androidx.compose.material.icons.automirrored.outlined.Logout
import androidx.compose.material.icons.outlined.NetworkPing
import androidx.compose.material.icons.outlined.Public
import androidx.compose.material.icons.outlined.Refresh
import androidx.compose.material.icons.outlined.Tune
import androidx.compose.material3.Icon
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.style.TextDirection
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.uacspoofer.mobile.engine.EngineMode
import com.uacspoofer.mobile.engine.wireguard.WgProbe
import com.uacspoofer.mobile.engine.wireguard.WgResult
import com.uacspoofer.mobile.engine.wireguard.WgSource
import com.uacspoofer.mobile.engine.wireguard.WgTunnelStore
import com.uacspoofer.mobile.engine.wireguard.Windscribe
import com.uacspoofer.mobile.engine.wireguard.WsApi
import com.uacspoofer.mobile.engine.wireguard.WsPreset
import com.uacspoofer.mobile.engine.wireguard.WsSettings
import com.uacspoofer.mobile.engine.wireguard.WsSettingsStore
import com.uacspoofer.mobile.simorgh.SelectionActions
import com.uacspoofer.mobile.simorgh.Target
import com.uacspoofer.mobile.simorgh.countryName
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

/**
 * Windscribe engine: native sign-in (username, password, 2FA code, text captcha when asked),
 * remaining data, free locations as WireGuard tunnels, anti-censorship settings, manual .conf
 * import as a fallback.
 */
@Composable
internal fun WindscribePage(onBack: () -> Unit, onConnect: () -> Unit, onProton: () -> Unit) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val store = remember(context) { WgTunnelStore.get(context) }
    val library by store.library.collectAsStateWithLifecycle()
    var settings by remember { mutableStateOf(WsSettingsStore.get(context)) }
    var account by remember { mutableStateOf(Windscribe.account(context)) }
    var username by remember { mutableStateOf("") }
    var password by remember { mutableStateOf("") }
    var code2fa by remember { mutableStateOf("") }
    var show2fa by remember { mutableStateOf(false) }
    var captcha by remember { mutableStateOf<Windscribe.LoginResult.Captcha?>(null) }
    var captchaAnswer by remember { mutableStateOf("") }
    var busy by remember { mutableStateOf(false) }
    var message by remember { mutableStateOf<String?>(null) }
    var testing by remember { mutableStateOf(false) }
    fun save(next: WsSettings) { settings = next; WsSettingsStore.save(context, next) }

    fun sync() {
        if (busy) return
        busy = true
        message = "در حال گرفتن مکان‌های رایگان و ساخت کانفیگ WireGuard…"
        scope.launch {
            message = runCatching {
                when (val r = Windscribe.sync(context)) {
                    is Windscribe.SyncResult.Ok -> { account = r.account; "${r.count} مکان Windscribe آماده است" }
                    Windscribe.SyncResult.SignedOut -> { account = null; "نشست منقضی شد؛ دوباره وارد شوید." }
                    is Windscribe.SyncResult.Failed -> r.message
                }
            }.getOrElse { Windscribe.messageFor(it) }
            busy = false
        }
    }

    fun handle(r: Windscribe.LoginResult) {
        when (r) {
            is Windscribe.LoginResult.Ok -> {
                account = r.account
                password = ""; code2fa = ""; captcha = null; captchaAnswer = ""; show2fa = false
                busy = false
                sync()
                return
            }
            is Windscribe.LoginResult.Captcha -> { captcha = r; captchaAnswer = ""; message = r.error ?: "کد داخل تصویر متنی را وارد کنید." }
            is Windscribe.LoginResult.Need2fa -> { show2fa = true; captcha = null; message = r.message }
            is Windscribe.LoginResult.Failed -> { captcha = null; message = r.message }
        }
        busy = false
    }

    fun signIn() {
        if (busy) return
        busy = true
        message = null
        val c = captcha
        scope.launch {
            val r = runCatching {
                if (c != null) Windscribe.login(context, username, password, code2fa, c.token, captchaAnswer)
                else Windscribe.begin(context, username, password, code2fa)
            }.getOrElse { Windscribe.LoginResult.Failed(Windscribe.messageFor(it)) }
            handle(r)
        }
    }

    LaunchedEffect(Unit) {
        if (account != null) runCatching {
            when (val r = Windscribe.refresh(context)) {
                is Windscribe.SyncResult.Ok -> {
                    account = r.account
                    if (r.count == 0) sync()
                }
                Windscribe.SyncResult.SignedOut -> account = null
                is Windscribe.SyncResult.Failed -> Unit
            }
        }
    }

    fun importConf(text: String, fileName: String?) {
        scope.launch {
            message = runCatching {
                val n = withContext(Dispatchers.IO) { store.importText(text, WgSource.WINDSCRIBE, Windscribe.nameFromFile(fileName)).size }
                if (n > 0) "$n مکان Windscribe اضافه شد" else "فایل کانفیگ WireGuard نبود"
            }.getOrElse { it.message ?: "کانفیگ خوانده نشد" }
        }
    }
    val picker = rememberLauncherForActivityResult(ActivityResultContracts.OpenMultipleDocuments()) { uris: List<Uri> ->
        uris.take(50).forEach { uri ->
            val name = runCatching {
                context.contentResolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)?.use { c -> if (c.moveToFirst()) c.getString(0) else null }
            }.getOrNull()
            val text = runCatching { context.contentResolver.openInputStream(uri)?.use { it.readBytes().take(256 * 1024).toByteArray().decodeToString() } }.getOrNull()
            if (text != null) importConf(text, name)
        }
    }
    val tunnels = library.tunnels.filter { it.source == WgSource.WINDSCRIBE }
    val acc = account

    SubPage(title = "Windscribe", onBack = onBack, subtitle = "حساب خودتان · رایگان ۱۰ گیگ در ماه") {
        if (acc == null) {
            item(key = "login") {
                SGroup("ورود به حساب Windscribe", footer = "نام کاربری و رمز مستقیم به سرور Windscribe فرستاده می‌شود؛ رمز در برنامه ذخیره نمی‌شود، فقط نشست ورود (رمزگذاری‌شده) نگه داشته می‌شود.") {
                    Column(Modifier.padding(14.dp)) {
                        SField(username, { username = it }, "نام کاربری", ltr = true)
                        Spacer(Modifier.height(10.dp))
                        SField(password, { password = it }, "رمز عبور", ltr = true, password = true)
                        if (show2fa) {
                            Spacer(Modifier.height(10.dp))
                            SField(code2fa, { code2fa = it.filter(Char::isDigit).take(8) }, "کد تأیید دومرحله‌ای (۶ رقم)", ltr = true, number = true)
                        }
                        captcha?.let { c ->
                            Spacer(Modifier.height(12.dp))
                            SText("کپچا", size = 13.sp, color = LocalSx.current.textDim)
                            Spacer(Modifier.height(6.dp))
                            Row(Modifier.fillMaxWidth().horizontalScroll(rememberScrollState())) {
                                BasicText(
                                    c.art,
                                    style = TextStyle(
                                        fontFamily = FontFamily.Monospace, fontSize = 7.sp, lineHeight = 8.sp,
                                        color = LocalSx.current.text, textDirection = TextDirection.Ltr,
                                    ),
                                    softWrap = false,
                                )
                            }
                            Spacer(Modifier.height(8.dp))
                            SField(captchaAnswer, { captchaAnswer = it.take(16) }, "پاسخ کپچا", ltr = true)
                        }
                        Spacer(Modifier.height(14.dp))
                        SButton(
                            if (busy) "در حال ورود…" else "ورود",
                            onClick = { signIn() },
                            modifier = Modifier.fillMaxWidth(),
                            enabled = !busy && username.isNotBlank() && password.isNotEmpty() && (captcha == null || captchaAnswer.isNotBlank()),
                        )
                    }
                }
            }
        } else {
            item(key = "account") {
                SGroup("حساب") {
                    SRow(Icons.Outlined.AccountCircle, acc.username.ifBlank { "Windscribe" }, if (acc.premium) "حساب Pro" else "حساب رایگان", titleLtr = true)
                    RowDivider()
                    SRow(Icons.Outlined.DataUsage, "حجم", acc.usage)
                    RowDivider()
                    SRow(Icons.Outlined.Refresh, if (busy) "در حال به‌روزرسانی…" else "به‌روزرسانی مکان‌ها", "فهرست مکان‌های رایگان و کانفیگ WireGuard را دوباره می‌گیرد") { sync() }
                    RowDivider()
                    SRow(Icons.AutoMirrored.Outlined.Logout, "خروج از حساب", "نشست و کانفیگ‌های ساخته‌شده پاک می‌شوند", tint = LocalSx.current.bad) {
                        if (!busy) scope.launch {
                            busy = true
                            runCatching { Windscribe.signOut(context) }
                            account = null; busy = false; message = "از حساب خارج شدید"
                        }
                    }
                }
            }
        }
        item(key = "tweaks") {
            SGroup("ضد سانسور", footer = "مسیریابی سرور: خودکار. «J - Iran Junk Packets» قبل از دست‌دادن WireGuard چند بسته‌ی تصادفی می‌فرستد (مثل AmneziaWG). پیش‌فرض خاموش است؛ اگر اتصال برقرار نشد خاموشش کنید.") {
                SToggleRow(Icons.Outlined.Tune, "Protocol Tweaks", if (settings.protocolTweaks) "فعال" else "غیرفعال", settings.protocolTweaks) { save(settings.copy(protocolTweaks = it)) }
                if (settings.protocolTweaks) {
                    WsPreset.entries.forEach { p ->
                        SRadioRow(p.label, if (p == WsPreset.IRAN_JUNK) "Jc=4 · Jmin=40 · Jmax=70" else null, settings.preset == p) { save(settings.copy(preset = p)) }
                    }
                }
                RowDivider()
                SRow(Icons.Outlined.Public, "Server Routing", "خودکار", trailing = { STag("Auto") })
            }
        }
        item(key = "loc-head") {
            SectionTitle("مکان‌ها (${tunnels.size})") {
                SChip(if (testing) "در حال پینگ…" else "پینگ", icon = Icons.Outlined.NetworkPing) {
                    if (testing || tunnels.isEmpty()) return@SChip
                    testing = true
                    scope.launch {
                        runCatching {
                            WgProbe.measureAll(context, tunnels.take(30)) { o ->
                                runCatching { store.recordResult(o.tunnelId, WgResult(o.latencyMs != null, o.latencyMs, System.currentTimeMillis(), o.error)) }
                            }
                        }
                        testing = false
                    }
                }
            }
        }
        if (tunnels.isEmpty()) item(key = "empty") {
            SNote(if (acc == null) "وارد حساب Windscribe شوید تا مکان‌های رایگان خودکار اضافه شوند، یا فایل‌های .conf ساخته‌شده را وارد کنید." else "هنوز مکانی نیست؛ «به‌روزرسانی مکان‌ها» را بزنید.")
        }
        items(tunnels, key = { it.id }) { t ->
            val result = library.results[t.id]
            val selected = library.selectedId == t.id
            Row(
                Modifier.fillMaxWidth().sxCard(LocalSx.current, highlight = selected)
                    .sxClick { SelectionActions.apply(context, Target(EngineMode.WIREGUARD, t.countryCode.orEmpty(), t.id), onConnect) }
                    .padding(horizontal = 14.dp, vertical = 12.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                FlagBox(t.countryCode, 26.dp)
                Spacer(Modifier.width(12.dp))
                Column(Modifier.weight(1f)) {
                    SText(countryName(t.countryCode).ifEmpty { t.name }, size = 15.sp, maxLines = 1)
                    SText(t.name, size = 12.sp, color = LocalSx.current.textDim, maxLines = 1)
                }
                PingPill(result?.latencyMs, measuring = testing && result == null, failed = result != null && !result.ok)
                if (!t.id.startsWith(WsApi.TUNNEL_PREFIX)) Icon(
                    Icons.Outlined.Delete, "حذف", tint = LocalSx.current.textFaint,
                    modifier = Modifier.padding(start = 6.dp).sxClick { store.delete(setOf(t.id)) }.padding(6.dp),
                )
            }
        }
        item(key = "file") {
            SGroup(footer = "اگر سرور Windscribe در دسترس نبود، فایل .conf ساخته‌شده در سایت Windscribe را این‌جا وارد کنید.") {
                SRow(Icons.Outlined.Description, "وارد کردن فایل .conf Windscribe", "روش جایگزین بدون ورود") {
                    runCatching { picker.launch(arrayOf("*/*")) }
                }
                RowDivider()
                SRow(Icons.Outlined.AccountCircle, "Proton VPN", "حساب رایگان Proton خودتان", onClick = onProton)
            }
        }
        message?.let { m -> item(key = "msg") { SNote(m) } }
    }
}
