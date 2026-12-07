import SwiftUI
import UIKit

/// 对方的分享码: eight cells, one per character. A single UIKit text field
/// spans them, its letters spaced to land in the cells, so the caret, the
/// selection and paste behave as in any text field. Ported from NapTable's
/// `ShareCodeTextField`.
@available(iOS 17.0, *)
struct NativeShareCodeField: View {
    @Binding var code: String
    var onSubmit: () -> Void

    @ScaledMetric private var codeFontSize: CGFloat = 24
    @State private var isFocused = false

    static let length = 8

    /// Upper case, letters and digits only, eight at most: what the field keeps
    /// of anything typed.
    static func normalized(_ value: String) -> String {
        String(value.uppercased().filter { $0.isASCII && ($0.isLetter || $0.isNumber) }.prefix(length))
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 14) {
            Text("对方的分享码")
                .font(.subheadline)
                .foregroundStyle(.secondary)
            GeometryReader { geometry in
                cells(width: geometry.size.width)
            }
            .frame(height: min(72, max(56, codeFontSize * 2)))
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }

    private func cells(width: CGFloat) -> some View {
        let spacing: CGFloat = 6
        let cellWidth = max(1, (width - spacing * CGFloat(Self.length - 1)) / CGFloat(Self.length))
        let fontSize = min(codeFontSize, cellWidth * 0.75)
        let font = UIFont.monospacedSystemFont(ofSize: fontSize, weight: .semibold)
        let characterWidth = ("M" as NSString).size(withAttributes: [.font: font]).width
        let inset = (cellWidth - characterWidth) / 2
        return NativeShareCodeTextField(text: $code, isFocused: $isFocused, fontSize: fontSize,
                                        characterSpacing: cellWidth + spacing - characterWidth, onSubmit: onSubmit)
            .padding(.leading, inset)
            .padding(.trailing, -(inset + spacing))
            .frame(maxWidth: .infinity, maxHeight: .infinity)
            .contentShape(Rectangle())
            .background {
                HStack(spacing: spacing) {
                    ForEach(0..<Self.length, id: \.self) { _ in
                        RoundedRectangle(cornerRadius: 10, style: .continuous)
                            .fill(Color(uiColor: .secondarySystemGroupedBackground))
                            .overlay {
                                RoundedRectangle(cornerRadius: 10, style: .continuous)
                                    .strokeBorder(isFocused ? AnyShapeStyle(.themeTint(0.55)) : AnyShapeStyle(.primary.opacity(0.12)),
                                                  lineWidth: 1)
                            }
                    }
                }
                .allowsHitTesting(false)
                .accessibilityHidden(true)
            }
    }
}

@available(iOS 17.0, *)
private struct NativeShareCodeTextField: UIViewRepresentable {
    @Binding var text: String
    @Binding var isFocused: Bool
    var fontSize: CGFloat
    var characterSpacing: CGFloat
    var onSubmit: () -> Void

    func makeUIView(context: Context) -> UITextField {
        let field = UITextField()
        field.delegate = context.coordinator
        field.borderStyle = .none
        field.keyboardType = .asciiCapable
        field.autocapitalizationType = .allCharacters
        field.autocorrectionType = .no
        field.spellCheckingType = .no
        field.smartInsertDeleteType = .no
        field.returnKeyType = .go
        field.accessibilityLabel = "对方的分享码"
        field.accessibilityIdentifier = "schedule.importShare.code"
        field.setContentCompressionResistancePriority(.defaultLow, for: .horizontal)
        return field
    }

    func updateUIView(_ field: UITextField, context: Context) {
        context.coordinator.parent = self
        field.defaultTextAttributes = [
            .font: UIFont.monospacedSystemFont(ofSize: fontSize, weight: .semibold),
            .kern: characterSpacing,
            .foregroundColor: UIColor.label,
        ]
        field.tintColor = UIColor(ScheduleThemeTextStyle().resolve(in: context.environment))
        field.isEnabled = context.environment.isEnabled
        if field.text != text { field.text = text }
        if !isFocused, field.isFirstResponder { field.resignFirstResponder() }
    }

    func makeCoordinator() -> Coordinator { Coordinator(self) }

    final class Coordinator: NSObject, UITextFieldDelegate {
        var parent: NativeShareCodeTextField
        init(_ parent: NativeShareCodeTextField) { self.parent = parent }

        func textField(_ field: UITextField, shouldChangeCharactersIn range: NSRange,
                       replacementString string: String) -> Bool {
            // A pasted share link or a code written with spaces or dashes becomes the code itself.
            if string.count > 1, let code = NativeSharedSchedule.normalizedCode(string) {
                apply(code, caret: code.utf16.count, to: field)
                return false
            }
            let current = (field.text ?? "") as NSString
            let next = NativeShareCodeField.normalized(current.replacingCharacters(in: range, with: string))
            let prefix = NativeShareCodeField.normalized(current.substring(to: range.location) + string)
            // Normalised before UIKit commits the edit, keeping the insertion point where it was.
            apply(next, caret: min(prefix.utf16.count, next.utf16.count), to: field)
            return false
        }

        private func apply(_ text: String, caret offset: Int, to field: UITextField) {
            field.text = text
            if let caret = field.position(from: field.beginningOfDocument, offset: offset) {
                field.selectedTextRange = field.textRange(from: caret, to: caret)
            }
            parent.text = text
        }

        func textFieldDidBeginEditing(_ field: UITextField) { parent.isFocused = true }
        func textFieldDidEndEditing(_ field: UITextField) { parent.isFocused = false }
        func textFieldShouldReturn(_ field: UITextField) -> Bool {
            // A whole code goes: the keyboard steps aside for the preview below.
            if parent.text.count == NativeShareCodeField.length { field.resignFirstResponder() }
            parent.onSubmit()
            return false
        }
    }
}
