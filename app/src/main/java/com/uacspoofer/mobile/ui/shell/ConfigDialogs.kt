package com.uacspoofer.mobile.ui.shell

import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Add
import androidx.compose.material.icons.outlined.ContentPaste
import androidx.compose.material.icons.outlined.Description
import androidx.compose.material.icons.outlined.Edit
import androidx.compose.material.icons.outlined.PhoneAndroid
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.uacspoofer.mobile.profiles.PhoneImportQr
import com.uacspoofer.mobile.profiles.PhoneImportServer

/** Add / edit dialog state for one config (id null = add). */
internal data class EditorState(val id: String?, val name: String, val uri: String, val error: String? = null)

internal fun configErrorFa(message: String): String = when {
    message.contains("clipboard", true) -> "کلیپ‌بورد کانفیگ معتبری ندارد"
    message.contains("unsupported", true) -> "این نوع کانفیگ پشتیبانی نمی‌شود"
    message.contains("empty", true) -> "لینک کانفیگ خالی است"
    message.contains("invalid", true) -> "کانفیگ معتبر نیست"
    message.any { it in '\u0600'..'\u06FF' } -> message
    else -> "کانفیگ وارد نشد ($message)"
}

@Composable
internal fun ConfigEditor(
    state: EditorState,
    onDismiss: () -> Unit,
    onPaste: () -> Unit,
    onFile: () -> Unit,
    onPhone: (() -> Unit)?,
    onChange: (EditorState) -> Unit,
    onSave: () -> Unit,
) {
    val sx = LocalSx.current
    SDialog(
        visible = true,
        title = if (state.id == null) "افزودن کانفیگ یا اشتراک" else "ویرایش کانفیگ",
        subtitle = if (state.id == null) "لینک VLESS، VMess، Trojan، چند لینک با هم یا لینک اشتراک" else null,
        icon = if (state.id == null) Icons.Outlined.Add else Icons.Outlined.Edit,
        onDismissRequest = onDismiss,
    ) {
        if (state.id == null) {
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                SButton("از کلیپ‌بورد", onPaste, Modifier.weight(1f), icon = Icons.Outlined.ContentPaste)
                SButton("از فایل", onFile, Modifier.weight(1f), primary = false, icon = Icons.Outlined.Description)
            }
            if (onPhone != null) {
                Spacer(Modifier.height(8.dp))
                SButton("از موبایل (QR)", onPhone, Modifier.fillMaxWidth(), primary = false, icon = Icons.Outlined.PhoneAndroid)
            }
            Spacer(Modifier.height(14.dp))
            SText("یا متن را بچسبانید:", size = 13.sp, color = sx.textDim)
            Spacer(Modifier.height(6.dp))
        }
        SField(state.name, { onChange(state.copy(name = it, error = null)) }, "نام (اختیاری)")
        Spacer(Modifier.height(8.dp))
        SField(state.uri, { onChange(state.copy(uri = it, error = null)) }, "vless://…  یا  https://…/sub", singleLine = false, ltr = true, minHeight = 96.dp)
        state.error?.let {
            Spacer(Modifier.height(6.dp))
            SText(it, size = 12.5.sp, color = sx.bad, maxLines = 3)
        }
        Spacer(Modifier.height(14.dp))
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            SButton("ذخیره", onSave, Modifier.weight(1f), enabled = state.uri.isNotBlank())
            SButton("انصراف", onDismiss, Modifier.weight(1f), primary = false)
        }
    }
}

/** Wide screens (TV/tablet): a local page a phone on the same Wi-Fi opens to send configs. */
@Composable
internal fun PhoneImportDialog(onImported: (String) -> Unit, onDismiss: () -> Unit, onFailed: () -> Unit) {
    val sx = LocalSx.current
    var url by remember { mutableStateOf<String?>(null) }
    DisposableEffect(Unit) {
        val server = PhoneImportServer(onImported)
        if (!server.start()) {
            onFailed()
            onDispose { }
        } else {
            url = server.url
            onDispose { server.stop() }
        }
    }
    val qr = remember(url) { url?.let { PhoneImportQr.bitmap(it)?.asImageBitmap() } }
    SDialog(visible = true, title = "افزودن کانفیگ با موبایل", icon = Icons.Outlined.PhoneAndroid, onDismissRequest = onDismiss) {
        SParagraph("با موبایلی که روی همین وای‌فای است این QR را اسکن کنید و در صفحه‌ای که باز می‌شود کانفیگ را بچسبانید.")
        Spacer(Modifier.height(14.dp))
        if (qr != null) {
            Image(qr, "QR", Modifier.align(Alignment.CenterHorizontally).size(220.dp).background(Color.White, RoundedCornerShape(12.dp)).padding(10.dp))
        }
        url?.let { SText(it, size = 12.5.sp, color = sx.accent, ltr = true, latin = true, modifier = Modifier.align(Alignment.CenterHorizontally).padding(top = 10.dp)) }
        Spacer(Modifier.height(12.dp))
        SButton("بستن", onDismiss, Modifier.fillMaxWidth(), primary = false)
    }
}
