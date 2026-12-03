import { Modal, Pressable, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import Button from '../ui/Button';
import { ModalToastHost } from '../ui/BeyouToast';

type AiOffDialogProps = {
  visible: boolean;
  /** While the call is in flight. */
  pending: boolean;
  onCancel: () => void;
  onConfirm: () => void;
};

/**
 * Asks before the AI side of Second Brain is turned off, because that deletes the overview.
 *
 * The app's own dialog, in the shape of `DeleteModal`, and not the system alert the old note
 * uses for "delete all": the body here runs to four sentences about what stops and what
 * stays, which the system alert sets in its own type with its own button order.
 */
export default function AiOffDialog({ visible, pending, onCancel, onConfirm }: AiOffDialogProps) {
  const { t } = useTranslation();
  // RN's Modal renders its children whether or not it is visible under jest.
  if (!visible) return null;

  return (
    <Modal visible transparent animationType="fade" onRequestClose={onCancel}>
      <View className="flex-1 items-center justify-center px-6" style={{ backgroundColor: 'rgba(0,0,0,0.5)' }}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('Cancel')}
          onPress={onCancel}
          testID="second-brain-ai-off-backdrop"
          style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }}
        />
        <View
          className="w-full max-w-[420px] rounded-card border border-border bg-surface p-5"
          testID="second-brain-ai-off-dialog"
        >
          <Text accessibilityRole="header" className="text-[15px] font-semibold tracking-[-0.01em] text-text">
            {t('SecondBrainAiOffConfirmTitle')}
          </Text>
          <Text className="mt-1.5 text-[13px] leading-[19px] text-text-2">{t('SecondBrainAiOffConfirmBody')}</Text>

          <View className="mt-4 flex-row flex-wrap justify-end gap-2">
            <Button
              text={t('Cancel')}
              mode="ghost"
              size="auto"
              disabled={pending}
              onPress={onCancel}
              testID="second-brain-ai-off-cancel"
            />
            <Button
              text={t('SecondBrainAiOffConfirm')}
              mode="danger"
              size="auto"
              submitting={pending}
              onPress={onConfirm}
              // Keeps its width while the spinner stands in for the label.
              className="min-w-[120px]"
              testID="second-brain-ai-off-confirm"
            />
          </View>
        </View>
      </View>
      {/* Toasts must be hosted INSIDE the modal's native window. See ModalToastHost. */}
      <ModalToastHost />
    </Modal>
  );
}
