import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '../../i18n';
import { CoPlayDock } from './CoPlayDock';
import { CallOverlay } from './CallOverlay';
import { INITIAL_CALL_STATE } from './callStateMachine';

describe('CoPlayDock and CallOverlay rendering', () => {
  it('renders compact Co-Play dock with mute, screen-share, expand, and hangup controls', () => {
    const html = renderToStaticMarkup(
      <I18nProvider language="en" bengaliDigits={false}>
        <CoPlayDock
          partnerName="Tariq"
          statusText="02:14"
          muted={false}
          cameraOff={false}
          isVideo
          screenSharing
          canShareScreen
          previewBadge="Simulated preview"
          onToggleMute={vi.fn()}
          onToggleCamera={vi.fn()}
          onToggleScreenShare={vi.fn()}
          onExpand={vi.fn()}
          onHangUp={vi.fn()}
        />
      </I18nProvider>
    );
    expect(html).toContain('Tariq');
    expect(html).toContain('02:14');
    expect(html).toContain('Simulated preview');
    expect(html).toContain('Sharing screen');
    expect(html).toContain('Mute microphone');
    expect(html).toContain('Stop sharing');
    expect(html).toContain('Expand call view');
    expect(html).toContain('Hang up');
  });

  it('hides screen-share control when browser lacks getDisplayMedia and not sharing', () => {
    const html = renderToStaticMarkup(
      <I18nProvider language="en" bengaliDigits={false}>
        <CoPlayDock
          partnerName="Nadia"
          statusText="00:45"
          muted
          cameraOff
          isVideo={false}
          screenSharing={false}
          canShareScreen={false}
          onToggleMute={vi.fn()}
          onToggleScreenShare={vi.fn()}
          onExpand={vi.fn()}
          onHangUp={vi.fn()}
        />
      </I18nProvider>
    );
    expect(html).toContain('Unmute microphone');
    expect(html).not.toContain('Share screen');
    expect(html).not.toContain('Stop sharing');
  });

  it('renders incoming video call banner with Answer audio, Answer video, and Decline', () => {
    const html = renderToStaticMarkup(
      <I18nProvider language="en" bengaliDigits={false}>
        <CallOverlay
          partnerName="Tariq"
          callState={{
            ...INITIAL_CALL_STATE,
            phase: 'incoming',
            callId: 'c-in',
            kind: 'video',
            direction: 'incoming',
          }}
          localStream={null}
          remoteStream={null}
          muted={false}
          cameraOff={false}
          onAccept={vi.fn()}
          onDecline={vi.fn()}
          onHangUp={vi.fn()}
          onToggleMute={vi.fn()}
          onToggleCamera={vi.fn()}
          onSwitchCamera={vi.fn()}
          onDismiss={vi.fn()}
        />
      </I18nProvider>
    );
    expect(html).toContain('Answer audio');
    expect(html).toContain('Answer video');
    expect(html).toContain('Decline call');
  });

  it('renders inline Reconnect action when ICE disconnects during an active call', () => {
    const html = renderToStaticMarkup(
      <I18nProvider language="bn" bengaliDigits={true}>
        <CallOverlay
          partnerName="তারিক"
          callState={{
            ...INITIAL_CALL_STATE,
            phase: 'reconnecting',
            callId: 'c-rec',
            kind: 'voice',
            direction: 'outgoing',
            connectedAtMs: Date.now() - 5000,
            errorCode: 'ice_disconnected',
          }}
          localStream={null}
          remoteStream={null}
          muted={false}
          cameraOff={false}
          onAccept={vi.fn()}
          onDecline={vi.fn()}
          onHangUp={vi.fn()}
          onToggleMute={vi.fn()}
          onToggleCamera={vi.fn()}
          onSwitchCamera={vi.fn()}
          onReconnect={vi.fn()}
          onToggleMinimized={vi.fn()}
          onDismiss={vi.fn()}
        />
      </I18nProvider>
    );
    expect(html).toContain('পুনরায় সংযোগ');
    expect(html).toContain('কো-প্লে বারে ছোট করুন');
  });
});
