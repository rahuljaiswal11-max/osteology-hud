import { AnimatePresence, motion } from 'framer-motion';
import { Check, RotateCcw, ShieldAlert, X } from 'lucide-react';
import { useState } from 'react';
import { useHudStore } from '../store/useHudStore';

export function CalibrationModal() {
  const open = useHudStore((s) => s.calibrationModalOpen);
  const setOpen = useHudStore((s) => s.setCalibrationModalOpen);
  const calibration = useHudStore((s) => s.calibration);
  const updateCalibration = useHudStore((s) => s.updateCalibration);
  const resetCalibration = useHudStore((s) => s.resetCalibration);
  const latestFrame = useHudStore((s) => s.latestFrame);

  const [step, setStep] = useState<1 | 2 | 3>(1);

  const captureNeutralPose = () => {
    const p = latestFrame?.pose ?? { pitch: 0, yaw: 0, roll: 0 };
    updateCalibration({
      neutralPose: {
        pitch: Number(p.pitch.toFixed(2)),
        yaw: Number(p.yaw.toFixed(2)),
        roll: Number(p.roll.toFixed(2)),
      },
      referenceIpdNorm: latestFrame?.ipdNorm || calibration.referenceIpdNorm,
    });
    setStep(2);
  };

  const finishCalibration = () => {
    updateCalibration({
      isCalibrated: true,
      calibratedAt: new Date().toISOString(),
      plateDetectedProxy: Boolean(latestFrame?.anchors?.plateBounds),
    });
    setOpen(false);
    setStep(1);
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
          onClick={() => setOpen(false)}
        >
          <motion.div
            initial={{ opacity: 0, y: 12, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.98 }}
            transition={{ duration: 0.16 }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded border border-[var(--lab-border-strong)] bg-[#0e1318] p-4 shadow-2xl"
          >
            <div className="mb-3 flex items-start justify-between">
              <div>
                <h2 className="text-sm font-semibold text-[#e6edf2]">
                  Sensor-Plate &amp; Scale Calibration
                </h2>
                <p className="font-mono-lab text-[10px] text-[#7a8b9b]">
                  STEP {step} OF 3 · MONOCULAR GEOMETRY PROXY
                </p>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="text-[#6d8091] hover:text-[#e6edf2] cursor-pointer"
                aria-label="Close calibration modal"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Step indicators */}
            <div className="mb-4 grid grid-cols-3 gap-1.5">
              {[1, 2, 3].map((n) => (
                <div
                  key={n}
                  className={`h-1 rounded-full ${
                    n <= step ? 'bg-[#5ee7f0]' : 'bg-[#1f2933]'
                  }`}
                />
              ))}
            </div>

            {step === 1 && (
              <div className="space-y-3 text-xs text-[#c7d5e0]">
                <p className="leading-relaxed">
                  Face the camera neutrally with eyes level and chin relaxed.
                  Capturing a baseline zeros out pose drift for pitch, yaw, and
                  roll readouts.
                </p>
                <div className="rounded border border-[var(--lab-border)] bg-[#080b0e] p-2.5 font-mono-lab text-[10px] space-y-1">
                  <div className="flex justify-between">
                    <span className="text-[#6d8091]">CURRENT POSE</span>
                    <span>
                      P {latestFrame?.pose.pitch.toFixed(1) ?? '0.0'}° · Y{' '}
                      {latestFrame?.pose.yaw.toFixed(1) ?? '0.0'}° · R{' '}
                      {latestFrame?.pose.roll.toFixed(1) ?? '0.0'}°
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#6d8091]">MEASURED IPD NORM</span>
                    <span className="text-[#5ee7f0]">
                      {latestFrame?.ipdNorm.toFixed(4) ?? '0.1600'}
                    </span>
                  </div>
                </div>
                <div className="flex justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      resetCalibration();
                      setStep(1);
                    }}
                    className="flex items-center gap-1 rounded-[3px] border border-[var(--lab-border)] px-2.5 py-1.5 font-mono-lab text-[10px] text-[#8ea0b0] hover:text-[#e6edf2] cursor-pointer"
                  >
                    <RotateCcw className="h-3 w-3" />
                    Reset Drift
                  </button>
                  <button
                    type="button"
                    onClick={captureNeutralPose}
                    className="rounded-[3px] border border-[#5ee7f0]/50 bg-[#5ee7f0]/15 px-3 py-1.5 font-mono-lab text-[10px] text-[#5ee7f0] hover:bg-[#5ee7f0]/25 cursor-pointer"
                  >
                    Capture Neutral &amp; Next
                  </button>
                </div>
              </div>
            )}

            {step === 2 && (
              <div className="space-y-3 text-xs text-[#c7d5e0]">
                <p className="leading-relaxed">
                  Adjust the physical IPD reference and target camera distance
                  proxy so millimeter-style ruler ticks match your setup.
                </p>
                <div className="space-y-2.5 rounded border border-[var(--lab-border)] bg-[#080b0e] p-3">
                  <label className="block space-y-1">
                    <div className="flex justify-between font-mono-lab text-[10px]">
                      <span className="text-[#8ea0b0]">Reference IPD (mm)</span>
                      <span className="text-[#5ee7f0]">{calibration.referenceIpdMm} mm</span>
                    </div>
                    <input
                      type="range"
                      className="lab-slider"
                      min={52}
                      max={74}
                      step={1}
                      value={calibration.referenceIpdMm}
                      onChange={(e) =>
                        updateCalibration({ referenceIpdMm: Number(e.target.value) })
                      }
                    />
                  </label>
                  <label className="block space-y-1">
                    <div className="flex justify-between font-mono-lab text-[10px]">
                      <span className="text-[#8ea0b0]">Target Distance (cm)</span>
                      <span className="text-[#5ee7f0]">{calibration.referenceDistanceCm} cm</span>
                    </div>
                    <input
                      type="range"
                      className="lab-slider"
                      min={30}
                      max={100}
                      step={5}
                      value={calibration.referenceDistanceCm}
                      onChange={(e) =>
                        updateCalibration({ referenceDistanceCm: Number(e.target.value) })
                      }
                    />
                  </label>
                  <label className="block space-y-1">
                    <div className="flex justify-between font-mono-lab text-[10px]">
                      <span className="text-[#8ea0b0]">Skull Scale Fine-Tune</span>
                      <span className="text-[#5ee7f0]">
                        {calibration.scaleMultiplier.toFixed(2)}×
                      </span>
                    </div>
                    <input
                      type="range"
                      className="lab-slider"
                      min={0.78}
                      max={1.25}
                      step={0.01}
                      value={calibration.scaleMultiplier}
                      onChange={(e) =>
                        updateCalibration({ scaleMultiplier: Number(e.target.value) })
                      }
                    />
                  </label>
                </div>
                <div className="flex justify-between pt-1">
                  <button
                    type="button"
                    onClick={() => setStep(1)}
                    className="rounded-[3px] border border-[var(--lab-border)] px-2.5 py-1.5 font-mono-lab text-[10px] text-[#8ea0b0] cursor-pointer"
                  >
                    Back
                  </button>
                  <button
                    type="button"
                    onClick={() => setStep(3)}
                    className="rounded-[3px] border border-[#5ee7f0]/50 bg-[#5ee7f0]/15 px-3 py-1.5 font-mono-lab text-[10px] text-[#5ee7f0] cursor-pointer"
                  >
                    Next: Plate Ref
                  </button>
                </div>
              </div>
            )}

            {step === 3 && (
              <div className="space-y-3 text-xs text-[#c7d5e0]">
                <p className="leading-relaxed">
                  Confirm the optical fiducial calibration plate width used in
                  your bench setup. Keep the plate below the chin so eyes and
                  nose landmarks remain unoccluded.
                </p>
                <label className="block space-y-1 rounded border border-[var(--lab-border)] bg-[#080b0e] p-3">
                  <div className="flex justify-between font-mono-lab text-[10px]">
                    <span className="text-[#8ea0b0]">Optical Plate Width</span>
                    <span className="text-[#5ee7f0]">{calibration.plateMmWidth} mm</span>
                  </div>
                  <input
                    type="range"
                    className="lab-slider"
                    min={40}
                    max={140}
                    step={2}
                    value={calibration.plateMmWidth}
                    onChange={(e) =>
                      updateCalibration({ plateMmWidth: Number(e.target.value) })
                    }
                  />
                </label>

                <div className="flex items-start gap-2 rounded border border-[#f5b942]/35 bg-[#f5b942]/[0.07] p-2.5 text-[10px] text-[#d5c5a3]">
                  <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#f5b942]" />
                  <span>
                    Calibration uses monocular RGB geometry proxies only and
                    remains explicitly labeled non-diagnostic and unverified for
                    clinical measurement.
                  </span>
                </div>

                <div className="flex justify-between pt-1">
                  <button
                    type="button"
                    onClick={() => setStep(2)}
                    className="rounded-[3px] border border-[var(--lab-border)] px-2.5 py-1.5 font-mono-lab text-[10px] text-[#8ea0b0] cursor-pointer"
                  >
                    Back
                  </button>
                  <button
                    type="button"
                    onClick={finishCalibration}
                    className="flex items-center gap-1 rounded-[3px] border border-[#3dd68c]/50 bg-[#3dd68c]/15 px-3 py-1.5 font-mono-lab text-[10px] text-[#3dd68c] hover:bg-[#3dd68c]/25 cursor-pointer"
                  >
                    <Check className="h-3.5 w-3.5" />
                    Lock Calibration
                  </button>
                </div>
              </div>
            )}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
