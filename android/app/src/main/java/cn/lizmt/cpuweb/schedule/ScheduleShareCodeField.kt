package cn.lizmt.cpuweb.schedule

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsFocusedAsState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.requiredWidth
import androidx.compose.foundation.layout.wrapContentSize
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.TextRange
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.TextFieldValue
import androidx.compose.ui.text.rememberTextMeasurer
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

/** What the eight-cell field keeps of anything typed or pasted (iOS `NativeShareCodeField`). */
internal object ShareCodeInput {
    const val LENGTH = 8

    /** Upper case, letters and digits only, eight at most. */
    fun normalized(value: String): String =
        value.uppercase(java.util.Locale.ROOT).filter { it in 'A'..'Z' || it in '0'..'9' }.take(LENGTH)

    /**
     * The field after an edit, and where the caret goes. A pasted share link
     * or a code written with spaces or dashes becomes the code itself; typing
     * keeps the caret where it was.
     */
    fun edit(before: String, after: TextFieldValue): TextFieldValue {
        val raw = after.text
        if (raw.length - before.length > 1) {
            SharedSchedule.normalizedCode(raw)?.let { return TextFieldValue(it, TextRange(it.length)) }
        }
        val next = normalized(raw)
        val caret = normalized(raw.take(after.selection.end.coerceIn(0, raw.length))).length.coerceAtMost(next.length)
        return TextFieldValue(next, TextRange(caret))
    }
}

/**
 * 对方的分享码: eight cells, one per character. A single text field spans
 * them, its letters spaced to land in the cells, so the caret, the selection
 * and paste behave as in any text field. Ported from iOS 4.22, which took it
 * from NapTable's `ShareCodeTextField`.
 */
@Composable
internal fun ShareCodeField(value: TextFieldValue, onValueChange: (TextFieldValue) -> Unit, onSubmit: () -> Unit, enabled: Boolean = true) {
    val scheme = MaterialTheme.colorScheme
    val interaction = remember { MutableInteractionSource() }
    val focused by interaction.collectIsFocusedAsState()
    val measurer = rememberTextMeasurer()
    val density = LocalDensity.current
    val submit by rememberUpdatedState(onSubmit)
    Column(Modifier.fillMaxWidth()) {
        Text("对方的分享码", fontSize = 13.sp, color = scheme.onSurfaceVariant)
        Spacer(Modifier.height(10.dp))
        BoxWithConstraints(Modifier.fillMaxWidth().height(56.dp)) {
            val spacing = 6.dp
            val cell = (maxWidth - spacing * (ShareCodeInput.LENGTH - 1)) / ShareCodeInput.LENGTH
            val fontSize = with(density) { minOf(24.sp.toPx(), cell.toPx() * 0.75f).toSp() }
            val base = TextStyle(fontFamily = FontFamily.Monospace, fontWeight = FontWeight.SemiBold, fontSize = fontSize, color = scheme.onSurface)
            val glyph = remember(fontSize, density) { measurer.measure("M", base).size.width.toFloat() }
            val inset = with(density) { ((cell.toPx() - glyph) / 2).toDp() }
            val tracking = with(density) { (cell.toPx() + spacing.toPx() - glyph).toSp() }
            Row(Modifier.fillMaxWidth().fillMaxHeight(), horizontalArrangement = Arrangement.spacedBy(spacing)) {
                repeat(ShareCodeInput.LENGTH) { index ->
                    // The cell the next character goes into is marked while typing.
                    val current = focused && index == value.text.length.coerceAtMost(ShareCodeInput.LENGTH - 1)
                    Box(
                        Modifier.weight(1f).fillMaxHeight().clip(RoundedCornerShape(10.dp)).background(scheme.surfaceContainerHigh)
                            .border(
                                if (current) 1.5.dp else 1.dp,
                                when {
                                    current -> scheme.primary
                                    focused -> scheme.primary.copy(alpha = 0.45f)
                                    else -> scheme.onSurface.copy(alpha = 0.12f)
                                },
                                RoundedCornerShape(10.dp),
                            ),
                    )
                }
            }
            BasicTextField(
                value = value,
                onValueChange = { onValueChange(ShareCodeInput.edit(value.text, it)) },
                enabled = enabled,
                singleLine = true,
                textStyle = base.copy(letterSpacing = tracking),
                cursorBrush = SolidColor(scheme.primary),
                interactionSource = interaction,
                keyboardOptions = KeyboardOptions(
                    capitalization = KeyboardCapitalization.Characters, autoCorrectEnabled = false,
                    keyboardType = KeyboardType.Ascii, imeAction = ImeAction.Go,
                ),
                keyboardActions = KeyboardActions(onGo = { submit() }),
                // Wider than the row by the spacing after the last letter, so eight letters never scroll.
                modifier = Modifier.fillMaxSize().wrapContentSize(Alignment.CenterStart, unbounded = true)
                    .requiredWidth(maxWidth + spacing + 12.dp).offset(x = inset)
                    .semantics { contentDescription = "对方的分享码" },
            )
        }
    }
}
