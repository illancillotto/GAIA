# GAIA Complexity Report

- Commit: `4b2a3f92e969da58cf681689a1c0a3e018ef189e`
- Files: `1`
- Callables: `71`
- Violations: `32` (`18` error, `14` warning)

## Top callable

| Path | Symbol | Line | Cog | Cyc | LOC | Nest | Params |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| `backend/app/modules/network/services.py` | `run_network_scan` | 1277 | 145 | 80 | 155 | 3 | 5 |
| `backend/app/modules/network/services.py` | `_resolve_http_metadata` | 608 | 44 | 20 | 57 | 5 | 2 |
| `backend/app/modules/network/services.py` | `_collect_enrichment` | 741 | 43 | 32 | 42 | 2 | 2 |
| `backend/app/modules/network/services.py` | `_resolve_snmp_metadata_async` | 674 | 30 | 16 | 40 | 3 | 1 |
| `backend/app/modules/network/services.py` | `_run_nmap_scan` | 855 | 28 | 21 | 32 | 1 | 2 |
| `backend/app/modules/network/services.py` | `_build_diff` | 969 | 22 | 14 | 24 | 2 | 2 |
| `backend/app/modules/network/services.py` | `_run_nmap_arp_scan` | 823 | 21 | 15 | 26 | 2 | 1 |
| `backend/app/modules/network/services.py` | `list_network_devices` | 1442 | 17 | 14 | 78 | 3 | 11 |
| `backend/app/modules/network/services.py` | `_resolve_snmp_metadata` | 722 | 15 | 9 | 14 | 3 | 1 |
| `backend/app/modules/network/services.py` | `_resolve_mac_from_arp_cache` | 119 | 15 | 8 | 29 | 3 | 1 |
| `backend/app/modules/network/services.py` | `get_network_dashboard_summary` | 1535 | 14 | 15 | 17 | 0 | 1 |
| `backend/app/modules/network/services.py` | `discover_hosts` | 908 | 14 | 12 | 27 | 2 | 3 |
| `backend/app/modules/network/services.py` | `_guess_operating_system` | 237 | 11 | 10 | 13 | 1 | 1 |
| `backend/app/modules/network/services.py` | `_resolve_mac_via_gateway_arp` | 182 | 11 | 9 | 31 | 2 | 1 |
| `backend/app/modules/network/services.py` | `_resolve_mac_via_arp_helper` | 160 | 11 | 9 | 17 | 2 | 1 |
| `backend/app/modules/network/services.py` | `_recent_bypass_signal_tags_for_device` | 310 | 11 | 7 | 30 | 3 | 3 |
| `backend/app/modules/network/services.py` | `_parse_netbios_name` | 419 | 11 | 7 | 11 | 2 | 1 |
| `backend/app/modules/network/services.py` | `_reconcile_missing_monitored_device` | 1198 | 9 | 8 | 49 | 2 | 4 |
| `backend/app/modules/network/services.py` | `_guess_device_type` | 226 | 9 | 8 | 9 | 1 | 1 |
| `backend/app/modules/network/services.py` | `_profile_communities` | 463 | 8 | 8 | 8 | 1 | 2 |
