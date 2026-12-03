// Tela 2: controle do carrinho (igual para BLE e Clássico)
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, Vibration, View } from 'react-native';
import Joystick from './Joystick';
import { Conexao, INTERVALO_MOVIMENTO_MS, comandoMovimento, misturar } from './protocolo';
import { cores } from './tema';

interface Props {
  conexao: Conexao;
  aoSair: (motivo?: string) => void;
}

export default function TelaControle({ conexao, aoSair }: Props) {
  const [joy, setJoy] = useState({ x: 0, y: 0 });
  const [velocidade, setVelocidade] = useState(100);
  const [farol, setFarol] = useState(false);
  const [setaEsq, setSetaEsq] = useState(false);
  const [setaDir, setSetaDir] = useState(false);
  const [alerta, setAlerta] = useState(false);
  const [stopTravado, setStopTravado] = useState(false);

  // o timer lê sempre o valor mais recente por refs
  const joyRef = useRef(joy);
  joyRef.current = joy;
  const velRef = useRef(velocidade);
  velRef.current = velocidade;
  const stopRef = useRef(stopTravado);
  stopRef.current = stopTravado;
  const enviandoRef = useRef(false);

  const enviar = useCallback(
    (cmd: string) => {
      conexao.enviar(cmd).catch((e: Error) => console.warn(`Falha ao enviar ${cmd}: ${e.message}`));
    },
    [conexao],
  );

  // Mensagens do carrinho e queda de conexão
  useEffect(() => {
    const tirarMsg = conexao.aoReceber((msg) => {
      if (msg === 'STOP:1') setStopTravado(true);
      if (msg === 'STOP:0') setStopTravado(false);
    });
    const tirarFim = conexao.aoDesconectar(() => aoSair('Conexão perdida com o carrinho.'));
    return () => {
      tirarMsg();
      tirarFim();
    };
  }, [conexao, aoSair]);

  // Movimento contínuo a cada 100 ms (o firmware para sozinho se isso parar de chegar)
  useEffect(() => {
    const timer = setInterval(async () => {
      if (enviandoRef.current) return; // não empilha escritas
      enviandoRef.current = true;
      const [esq, dir] = stopRef.current
        ? [0, 0]
        : misturar(joyRef.current.x, joyRef.current.y, velRef.current);
      try {
        await conexao.enviar(comandoMovimento(esq, dir));
      } catch {
        // falha pontual: tenta de novo no próximo ciclo
      } finally {
        enviandoRef.current = false;
      }
    }, INTERVALO_MOVIMENTO_MS);
    return () => {
      clearInterval(timer);
      conexao.enviar(comandoMovimento(0, 0)).catch(() => {});
    };
  }, [conexao]);

  const alternarSeta = (esquerda: boolean) => {
    if (esquerda) {
      const novo = !setaEsq;
      setSetaEsq(novo);
      if (novo) {
        setSetaDir(false);
        setAlerta(false);
      }
      enviar(`LEFT:${novo ? 1 : 0}`);
    } else {
      const novo = !setaDir;
      setSetaDir(novo);
      if (novo) {
        setSetaEsq(false);
        setAlerta(false);
      }
      enviar(`RIGHT:${novo ? 1 : 0}`);
    }
  };

  const alternarAlerta = () => {
    const novo = !alerta;
    setAlerta(novo);
    if (novo) {
      setSetaEsq(false);
      setSetaDir(false);
    }
    enviar(`HAZARD:${novo ? 1 : 0}`);
  };

  const stopOuLiberar = () => {
    Vibration.vibrate(60);
    if (stopTravado) {
      setStopTravado(false);
      enviar('RELEASE');
    } else {
      setStopTravado(true);
      setJoy({ x: 0, y: 0 });
      enviar('STOP');
    }
  };

  const desconectar = () => {
    Alert.alert('Desconectar', 'Desconectar do carrinho?', [
      { text: 'Cancelar', style: 'cancel' },
      { text: 'Desconectar', style: 'destructive', onPress: () => aoSair() },
    ]);
  };

  const [esq, dir] = stopTravado ? [0, 0] : misturar(joy.x, joy.y, velocidade);

  return (
    <View style={styles.tela}>
      <View style={styles.topo}>
        <View style={{ flex: 1 }}>
          <Text style={styles.nome}>{conexao.nome}</Text>
          <Text style={styles.modo}>{conexao.modo === 'ble' ? 'Conectado por BLE' : 'Conectado por Bluetooth Clássico'}</Text>
        </View>
        <Pressable onPress={desconectar} style={styles.sair}>
          <Text style={styles.sairTexto}>Desconectar</Text>
        </Pressable>
      </View>

      <View style={styles.linha}>
        <BotaoAlternar rotulo="◀ Seta" ativo={setaEsq} cor={cores.seta} aoTocar={() => alternarSeta(true)} />
        <BotaoAlternar
          rotulo="Farol"
          ativo={farol}
          cor={cores.farol}
          aoTocar={() => {
            const novo = !farol;
            setFarol(novo);
            enviar(`LIGHT:${novo ? 1 : 0}`);
          }}
        />
        <BotaoAlternar rotulo="⚠ Alerta" ativo={alerta} cor={cores.alerta} aoTocar={alternarAlerta} />
        <BotaoAlternar rotulo="Seta ▶" ativo={setaDir} cor={cores.seta} aoTocar={() => alternarSeta(false)} />
      </View>

      <Pressable
        style={({ pressed }) => [styles.buzina, pressed && { opacity: 0.6 }]}
        onPress={() => {
          Vibration.vibrate(20);
          enviar('H');
        }}
      >
        <Text style={styles.buzinaTexto}>Buzina</Text>
      </Pressable>

      <View style={styles.centro}>
        <Joystick desativado={stopTravado} aoMover={(x, y) => setJoy({ x, y })} />
        <Text style={styles.motores}>
          Esquerdo {esq}%   ·   Direito {dir}%
        </Text>
      </View>

      <View style={styles.velocidade}>
        <Pressable style={styles.passo} onPress={() => setVelocidade((v) => Math.max(20, v - 10))}>
          <Text style={styles.passoTexto}>−</Text>
        </Pressable>
        <Text style={styles.velTexto}>Velocidade máx. {velocidade}%</Text>
        <Pressable style={styles.passo} onPress={() => setVelocidade((v) => Math.min(100, v + 10))}>
          <Text style={styles.passoTexto}>+</Text>
        </Pressable>
      </View>

      <Pressable
        onPress={stopOuLiberar}
        style={({ pressed }) => [
          styles.stop,
          { backgroundColor: stopTravado ? cores.liberar : cores.stop },
          pressed && { opacity: 0.8 },
        ]}
      >
        <Text style={styles.stopTexto}>{stopTravado ? 'LIBERAR' : 'STOP'}</Text>
      </Pressable>
    </View>
  );
}

function BotaoAlternar(props: { rotulo: string; ativo: boolean; cor: string; aoTocar: () => void }) {
  return (
    <Pressable
      onPress={props.aoTocar}
      style={[
        styles.alternar,
        { borderColor: props.ativo ? props.cor : '#44444a', backgroundColor: props.ativo ? `${props.cor}40` : 'transparent' },
      ]}
    >
      <Text style={[styles.alternarTexto, props.ativo && { color: props.cor }]}>{props.rotulo}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  tela: { flex: 1, padding: 16, gap: 12 },
  topo: { flexDirection: 'row', alignItems: 'center' },
  nome: { color: cores.texto, fontSize: 18, fontWeight: '700' },
  modo: { color: cores.textoFraco, fontSize: 13 },
  sair: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 8, backgroundColor: cores.cartao },
  sairTexto: { color: cores.texto },
  linha: { flexDirection: 'row', gap: 8 },
  alternar: { flex: 1, borderWidth: 2, borderRadius: 10, paddingVertical: 12, alignItems: 'center' },
  alternarTexto: { color: cores.texto, fontWeight: '600', fontSize: 13 },
  buzina: { backgroundColor: cores.cartao, borderRadius: 10, paddingVertical: 12, alignItems: 'center' },
  buzinaTexto: { color: cores.texto, fontWeight: '700' },
  centro: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 10 },
  motores: { color: cores.textoFraco, fontSize: 12 },
  velocidade: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  passo: {
    width: 48,
    height: 40,
    borderRadius: 10,
    backgroundColor: cores.cartao,
    alignItems: 'center',
    justifyContent: 'center',
  },
  passoTexto: { color: cores.texto, fontSize: 22, fontWeight: '700' },
  velTexto: { color: cores.texto, fontSize: 15 },
  stop: { height: 68, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  stopTexto: { color: '#fff', fontSize: 24, fontWeight: '800', letterSpacing: 3 },
});
