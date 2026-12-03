// Joystick virtual. Devolve x e y entre -1 e 1 (y positivo = frente).
// Ao soltar, volta ao centro -> o carrinho para, sem travar.
import React, { useMemo, useRef, useState } from 'react';
import { PanResponder, StyleSheet, View } from 'react-native';

interface Props {
  tamanho?: number;
  desativado?: boolean;
  aoMover: (x: number, y: number) => void;
}

const RAIO_CABECA = 32;

export default function Joystick({ tamanho = 260, desativado = false, aoMover }: Props) {
  const [pino, setPino] = useState({ x: 0, y: 0 });
  const raio = tamanho / 2 - RAIO_CABECA;

  // refs para o PanResponder (criado uma vez) enxergar valores atuais
  const aoMoverRef = useRef(aoMover);
  aoMoverRef.current = aoMover;
  const desativadoRef = useRef(desativado);
  desativadoRef.current = desativado;

  const responder = useMemo(() => {
    const mover = (lx: number, ly: number) => {
      let dx = lx - tamanho / 2;
      let dy = ly - tamanho / 2;
      const d = Math.hypot(dx, dy);
      if (d > raio) {
        dx = (dx / d) * raio;
        dy = (dy / d) * raio;
      }
      setPino({ x: dx, y: dy });
      aoMoverRef.current(dx / raio, -dy / raio);
    };
    const soltar = () => {
      setPino({ x: 0, y: 0 });
      aoMoverRef.current(0, 0);
    };
    return PanResponder.create({
      onStartShouldSetPanResponder: () => !desativadoRef.current,
      onMoveShouldSetPanResponder: () => !desativadoRef.current,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: (e) => mover(e.nativeEvent.locationX, e.nativeEvent.locationY),
      onPanResponderMove: (e) => mover(e.nativeEvent.locationX, e.nativeEvent.locationY),
      onPanResponderRelease: soltar,
      onPanResponderTerminate: soltar,
    });
  }, [tamanho, raio]);

  return (
    <View
      {...responder.panHandlers}
      style={[
        styles.base,
        { width: tamanho, height: tamanho, borderRadius: tamanho / 2, opacity: desativado ? 0.35 : 1 },
      ]}
    >
      {/* eixos-guia; pointerEvents none para não roubar o toque (locationX fica relativo à base) */}
      <View pointerEvents="none" style={[styles.eixoV, { height: tamanho - 20, left: tamanho / 2 - 0.5, top: 10 }]} />
      <View pointerEvents="none" style={[styles.eixoH, { width: tamanho - 20, top: tamanho / 2 - 0.5, left: 10 }]} />
      <View
        pointerEvents="none"
        style={[
          styles.cabeca,
          {
            left: tamanho / 2 - RAIO_CABECA + pino.x,
            top: tamanho / 2 - RAIO_CABECA + pino.y,
          },
        ]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  base: {
    backgroundColor: '#2a2a2e',
    borderWidth: 2,
    borderColor: '#55555c',
  },
  eixoV: { position: 'absolute', width: 1, backgroundColor: '#55555c' },
  eixoH: { position: 'absolute', height: 1, backgroundColor: '#55555c' },
  cabeca: {
    position: 'absolute',
    width: RAIO_CABECA * 2,
    height: RAIO_CABECA * 2,
    borderRadius: RAIO_CABECA,
    backgroundColor: '#ff9800',
  },
});
