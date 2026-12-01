"use client";

import { Phone, ShieldAlert, HeartHandshake, Flame, Stethoscope, Car } from "lucide-react";
import { EMERGENCY_SERVICES } from "@/data/emergencyServices";
import { type EmergencyCategory } from "@/types/sos";
import { useAppMode } from "@/context/AppModeContext";
import { usePracticeMode } from "@/context/PracticeModeContext";

export function EmergencyDialerGrid() {
  const { triggerHaptic } = useAppMode();
  const { isPracticeMode, showSimulationModal } = usePracticeMode();

  const getCategoryIcon = (category: EmergencyCategory) => {
    switch (category) {
      case "police":
        return ShieldAlert;
      case "gender":
        return HeartHandshake;
      case "medical":
        return Stethoscope;
      case "fire":
        return Flame;
      case "transit":
        return Car;
      default:
        return Phone;
    }
  };

  return (
    <section aria-label="Marcación Telefónica Directa de Emergencia" className="space-y-4">
      <div className="space-y-1">
        <h2 className="text-base font-semibold text-white">
          Marcado Directo de Emergencia (Medellín)
        </h2>
        <p className="text-sm text-gray-400">
          Llamada Gratuita
        </p>
      </div>

      <div className="grid gap-2">
        {EMERGENCY_SERVICES.map((service) => {
          const Icon = getCategoryIcon(service.category);
          const content = (
            <>
              <div className="flex items-center gap-3 min-w-0">
                <div className="flex w-6 shrink-0 items-center justify-center">
                  <Icon
                    className="w-6 h-6"
                    style={{ color: service.accentColor }}
                    aria-hidden="true"
                  />
                </div>

                <div className="min-w-0 text-left">
                  <span className="block text-base font-semibold leading-snug text-white">
                    {service.shortName}
                  </span>
                  <span className="mt-1 block text-sm leading-relaxed text-gray-400">
                    {service.description}
                  </span>
                </div>
              </div>

              <Phone className="h-5 w-5 shrink-0 text-gray-400" aria-hidden="true" />
            </>
          );

          if (isPracticeMode) {
            return (
              <button
                key={service.id}
                type="button"
                onClick={() => {
                  triggerHaptic(
                    60,
                    `Simulación de llamada a ${service.shortName} (${service.phone}) abierta.`
                  );
                  showSimulationModal({
                    title: `Simulación: Llamada a ${service.name}`,
                    message: `En una emergencia real tu teléfono llamará a ${service.name} (${service.phone}). En modo de práctica no se realiza ninguna llamada telefónica.`,
                    phoneNumber: service.phone,
                    serviceName: service.name,
                    details: [
                      service.description,
                      'Recuerda tener lista tu dirección actual y explicar claramente la situación.',
                    ],
                  });
                }}
                aria-label={`Simulación: Llamar a ${service.name} al ${service.phone}`}
                className="touch-target-min flex w-full items-center justify-between gap-3 rounded-xl border border-gray-800 bg-gray-900/50 p-4 text-white transition-colors hover:bg-gray-800 focus-visible:outline-2 focus-visible:outline-amber-300"
              >
                {content}
              </button>
            );
          }

          return (
            <a
              key={service.id}
              href={`tel:${service.phone}`}
              onClick={() =>
                triggerHaptic(
                  60,
                  `Iniciando llamada a ${service.shortName} (${service.phone}).`
                )
              }
              aria-label={`Llamar a ${service.name} al ${service.phone}`}
              className="touch-target-min flex items-center justify-between gap-3 rounded-xl border border-gray-800 bg-gray-900/50 p-4 text-white transition-colors hover:bg-gray-800"
            >
              {content}
            </a>
          );
        })}
      </div>
    </section>
  );
}

