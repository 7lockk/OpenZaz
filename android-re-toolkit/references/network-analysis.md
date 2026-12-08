# Análise de Rede (Wireshark/tshark, mitmproxy, Scapy, tcpdump)

> **Escopo obrigatório:** capture e inspecione tráfego apenas de dispositivos e aplicativos próprios ou em ambientes de teste autorizados.

## 1. Wireshark / tshark
- **Repositório oficial:** https://github.com/wireshark/wireshark
- **Função:** dissecação profunda de protocolos em arquivos `.pcap`/`.pcapng`.
- **Compatibilidade Termux:** `wireshark` GUI exige PC/Linux. A CLI `tshark` funciona no Termux (`pkg install -y root-repo && pkg install -y tshark`) para leitura offline de PCAPs sem root.
- **Comandos úteis (offline PCAP):**
  ```bash
  tshark -r capture.pcap -q -z io,phs
  tshark -r capture.pcap -Y "http || tls.handshake.type == 1" -T fields -e ip.dst -e tls.handshake.extensions_server_name -e http.host
  ```

## 2. mitmproxy
- **Repositório oficial:** https://github.com/mitmproxy/mitmproxy
- **Função:** proxy HTTP/HTTPS/WebSocket interativo (`mitmproxy`, `mitmdump`, `mitmweb`) para auditar chamadas REST/GraphQL/TLS de apps em teste.
- **Limitações no Android/Termux:**
  - Compilar dependências Rust/cryptography do `mitmproxy` no Termux pode ser pesado; quando possível, rode em host Linux/PC na mesma LAN e aponte o proxy Wi-Fi do Android.
  - No Android 7+, apps só confiam em CA de usuário se declararem `<certificates src="user"/>` no `network_security_config.xml` (em builds de teste/debug) ou em dispositivo de teste com CA no store de sistema (root).
- **Comandos úteis:**
  ```bash
  mitmdump -p 8080 -w traffic.flow
  mitmdump -nr traffic.flow "~d api.exemplo.com"
  ```

## 3. Scapy
- **Repositório oficial:** https://github.com/secdev/scapy
- **Instalação no Termux:** `pip install scapy`
- **Compatibilidade:** leitura e análise programática de arquivos `.pcap` funciona **sem root** no Termux; envio/captura em raw socket exige root.
- **Exemplo de leitura offline em Python:**
  ```bash
  python3 -c "from scapy.all import rdpcap; pkts=rdpcap('capture.pcap'); print(len(pkts), pkts.summary())"
  ```

## 4. tcpdump
- **Repositório oficial:** https://github.com/the-tcpdump-group/tcpdump
- **Instalação no Termux:** `pkg install -y root-repo && pkg install -y tcpdump`
- **Limitação:** ler arquivos PCAP (`tcpdump -r arquivo.pcap`) não precisa de root; captura ao vivo em interfaces de rede do Android (`-i any`) **exige root** (`su -c tcpdump ...`).
- **Comandos úteis:**
  ```bash
  tcpdump -nn -r capture.pcap -c 40
  ```
