# tradeoff-lab

[English](README.md) | ภาษาไทย

ระบบสั่งซื้อตัวเดียวกัน ทำขึ้นสามแบบ คือ modular monolith, monolith ตัวเดิมที่เลื่อนการตัดเงินได้ และ microservices ที่คุยกันผ่าน event จากนั้นยิงโหลดใส่และตั้งใจทำให้พังทุกแบบ เอาไว้คุยเรื่องสถาปัตยกรรมกันด้วยตัวเลข แทนที่จะเถียงกันด้วยความรู้สึก

[![CI](https://github.com/nuttakulsv/tradeoff-lab/actions/workflows/ci.yml/badge.svg)](https://github.com/nuttakulsv/tradeoff-lab/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
![NestJS 12](https://img.shields.io/badge/NestJS-12-e0234e)
![NATS JetStream](https://img.shields.io/badge/NATS-JetStream-27aae1)

![กรณีปกติ: ออเดอร์ที่ยืนยันได้ต่อวินาที และเวลาที่ลูกค้ารอจนได้คำตอบ](docs/charts/baseline.svg)

|                                                               | Modular monolith | Monolith + เลื่อนตัดเงิน | Microservices + events |
| ------------------------------------------------------------- | ---------------: | -----------------------: | ---------------------: |
| ออเดอร์ที่ยืนยันได้ต่อวินาที (ลูกค้า 64 คน)                   |        **1,077** |                      849 |                    310 |
| เวลารอจนได้คำตอบสุดท้าย p95                                   |        **80 ms** |                   145 ms |                 309 ms |
| ระบบจ่ายเงินล่ม 10 วินาที: ออเดอร์ที่ถูกปฏิเสธ                |              336 |                    **0** |                  **0** |
| ระบบจ่ายเงินล่ม 10 วินาที: ลูกค้าที่รอนานที่สุด               |        **0.5 s** |                   13.1 s |                 12.3 s |
| คำตอบจากระบบจ่ายเงินหาย 10 วินาที: โดนตัดเงินแต่ไม่ได้ออเดอร์ |          **336** |                        0 |                      0 |
| `kill -9` กลางคัน: request ที่ล้มเหลว                         |            1,781 |                    1,776 |                  **0** |
| หน่วยความจำตอนว่าง                                            |           105 MB |                    95 MB |  381 MB + broker 19 MB |
| ตัวที่ต้อง deploy / container / env var                       |        1 / 3 / 3 |                1 / 3 / 4 |             5 / 8 / 16 |

วัดบน Apple M2 (8 คอร์ RAM 8 GB) เครื่องเดียว ทุกอย่างรันในเครื่อง รัน scenario ละสามรอบ แต่ละช่องมาจากรอบที่ throughput เป็นค่ากลาง ผลแกว่งระหว่างรอบพอสมควร ที่ลูกค้า 64 คน monolith สองแบบได้ช่วงที่ทับกัน (736 ถึง 1,178 กับ 833 ถึง 1,119 ออเดอร์ต่อวินาที) แถวนั้นจึงบอกไม่ได้ว่าใครเร็วกว่า ดูช่วงของทุกตัวเลขได้ใน [results/summary.md](results/summary.md)

สามผลลัพธ์ที่มองข้ามได้ง่าย:

1. **"ไม่ได้คำตอบ" ไม่ได้แปลว่า "ไม่ได้ตัดเงิน"** ถ้า provider ตัดเงินแล้วสายหลุด monolith แบบธรรมดาจะบอกลูกค้าว่าจ่ายไม่สำเร็จ เกิดขึ้นครบทั้งสามรอบ รอบละ 154 ถึง 336 คน
2. **ตารางเดียวแก้ได้เกือบหมด** แค่เก็บรายการที่ไม่ได้คำตอบไว้ในตารางแล้วตัดเงินใหม่ภายหลัง monolith ก็ได้ผลเท่ากับ microservices ใน scenario เรื่องจ่ายเงินทั้งสองตัว ด้วยโค้ดเพิ่ม 75 บรรทัดและไม่ต้องมี broker แต่ไม่ช่วยตอนที่ตัว process เองตาย
3. **network แค่ 1 ms ลบความได้เปรียบของ monolith** เมื่อเพิ่มดีเลย์ 1 ms ต่อขาระหว่าง process ที่ลูกค้า 64 คน monolith ทำได้ 86 ออเดอร์ต่อวินาที ส่วน microservices ได้ 79 [ต้นเหตุคือ row lock](#เมื่อมี-network-คั่นกลาง)

## เริ่มใช้งาน

```bash
git clone https://github.com/nuttakulsv/tradeoff-lab.git
cd tradeoff-lab && npm install
npm run lab -- contract all
```

```console
monolith: up in 520 ms, running contract tests
 Test Files  1 passed (1)
      Tests  11 passed (11)
monolith-deferred: up in 415 ms, running contract tests
 Test Files  1 passed (1)
      Tests  11 passed (11)
microservices: up in 554 ms, running contract tests
 Test Files  1 passed (1)
      Tests  11 passed (11)
```

ไม่ต้องมี Docker ตัว lab จะเปิด PostgreSQL 18 ตัวจริงผ่าน package [`embedded-postgres`](https://github.com/leinelissen/embedded-postgres) และโหลด `nats-server` เวอร์ชันที่ล็อกไว้มาเก็บใน `.lab/` ต้องใช้ Node 22.12 ขึ้นไป

| คำสั่ง                         | ทำอะไร                                                                                                          |
| ------------------------------ | --------------------------------------------------------------------------------------------------------------- |
| `npm run lab -- contract all`  | รัน contract test แบบ black-box กับทุกแบบ                                                                       |
| `npm run lab -- run all crash` | รัน scenario เดียวกับทุกแบบ (`--quick` รันแค่ 20% ของเวลา, `--runs 3` รันซ้ำ, `--net 1` เพิ่มดีเลย์ 1 ms ต่อขา) |
| `npm run bench`                | รันทุก scenario กับทุกแบบสามรอบ แล้วสร้างรายงานกับกราฟใหม่ (ประมาณ 40 นาที)                                     |
| `npm run lab -- up monolith`   | เปิดแบบที่เลือกทิ้งไว้ที่ port 4000 (microservices ใช้ 4100)                                                    |

ถ้าจะใช้ Docker:

```bash
docker compose --profile monolith up --build --wait        # http://localhost:4000
docker compose --profile microservices up --build --wait   # http://localhost:4100
```

## เทียบอะไรกับอะไร

ร้านค้าเล็ก ๆ ร้านหนึ่ง สั่งซื้อได้ (จองสต็อก ตัดเงินผ่าน payment provider แล้วยืนยัน) ยกเลิกได้ (คืนเงิน คืนสต็อก) ดูออเดอร์ได้ และมีแจ้งเตือนเมื่อยืนยัน ทุกแบบใช้ [OpenAPI spec](openapi.yaml) ตัวเดียวกัน และต้องผ่าน [contract test](contract/orders.contract.ts) ชุดเดียวกัน

**Modular monolith** NestJS process เดียว แบ่ง module เป็น orders, inventory, payments, notifications แต่ละ module มี schema ของตัวเองใน PostgreSQL ก้อนเดียว ตอนสั่งซื้อ ระบบจองสต็อกใน transaction เดียวกับการสร้างออเดอร์ เรียก payment provider แล้วตอบ `201 CONFIRMED` หรือ `201 REJECTED` ทันที ถ้า process ตายกลางคัน จะมี recovery job มาเก็บงานให้จบ

**Monolith + เลื่อนตัดเงิน** process และโค้ดชุดเดียวกัน แค่เปิดด้วย `PAYMENT_MODE=deferred` ถ้าตัดเงินแล้วไม่ได้คำตอบ ระบบจะเก็บออเดอร์ไว้ในตาราง ตอบ `202 PENDING` แล้วให้ job ใน process เดิมลองตัดเงินใหม่แบบ backoff ([เหตุผล](docs/decisions/0005-deferred-payment-variant.md))

**Microservices แบบ event-driven** ห้า process (gateway, orders, inventory, payments, notifications) ฐานข้อมูลสี่ก้อน คั่นกลางด้วย NATS JetStream ตัว orders ตอบ `202 PENDING` กลับไปก่อน แล้วให้ saga พาออเดอร์ไปจนถึงสถานะสุดท้าย ทุก service มี outbox, consumer ทุกตัว idempotent และมี compensation เมื่อจ่ายเงินไม่ผ่าน

ดู sequence diagram ได้ที่ [docs/architecture.md](docs/architecture.md) ส่วนที่ใช้ร่วมกัน (schema ของ request, SQL, client ของ payment) อยู่ใน `src/shared/` ผลต่างที่ออกมาจึงมาจากโครงสร้าง ไม่ได้มาจากว่าฝั่งไหนเขียน query เก่งกว่า ([เหตุผล](docs/decisions/0004-shared-code.md))

## วิธีวัด

- ใช้ load generator แบบ closed loop ([harness/load.ts](harness/load.ts)) ลูกค้าจำลองแต่ละคนสั่งของ แล้ว poll ทุก 50 ms จนออเดอร์เป็น CONFIRMED หรือ REJECTED ค่อยสั่งชิ้นถัดไป "เวลารอจนได้คำตอบ" คือเวลาที่ลูกค้ารอจริง ออเดอร์ที่ตอบ 202 จะรวมเวลาที่เสียไปกับการ poll ด้วย ใน[ผลเต็ม](results/summary.md)จึงมีเวลาฝั่ง server ที่ไม่รวมการ poll ให้ดูด้วย
- จบแต่ละ scenario แล้ว [harness/check.ts](harness/check.ts) จะเปิดดูฐานข้อมูลกับสมุดบัญชีของ payment provider เพื่อนับว่ามีออเดอร์ค้าง ออเดอร์ซ้ำ สต็อกหายหรือขายเกิน เงินถูกตัดแต่ไม่มีออเดอร์ ออเดอร์ยืนยันแต่ไม่ได้เงิน หรือไม่ได้แจ้งลูกค้าบ้างไหม monolith แบบธรรมดาไม่ผ่านข้อนี้ใน scenario lost-answers ส่วน run อื่นใน README นี้ผ่านทุกข้อ
- payment provider ปลอมตอบใน 50 ms เป็นค่าเริ่มต้น และสั่งให้ช้า ให้ error หรือให้ล่มระหว่างรันได้
- ทุก scenario เริ่มจากฐานข้อมูลเปล่าและ broker ใหม่ การรันซ้ำจะวนครบทุกแบบก่อนขึ้นรอบใหม่ ถ้าเครื่องช้าลงระหว่างทางก็โดนเท่ากันทุกแบบ
- `--net 1` ใส่ TCP proxy ที่หน่วงทุก packet 1 ms ไว้ระหว่างแอปกับฐานข้อมูล แอปกับ broker และ gateway กับ service ([รายละเอียด](docs/decisions/0006-repeats-and-latency.md))

| Scenario                | เกิดอะไรขึ้น                                                                                              |
| ----------------------- | --------------------------------------------------------------------------------------------------------- |
| baseline-c1 / c16 / c64 | กรณีปกติ ลูกค้า 1, 16 และ 64 คน นาน 20 วินาที                                                             |
| hot-item                | ลูกค้า 32 คนแย่งกันซื้อกล่องขนมไหว้พระจันทร์ที่มี 100 กล่อง                                               |
| slow-payment            | payment provider ใช้เวลา 2 วินาทีต่อครั้ง                                                                 |
| payment-outage          | payment provider ล่มตั้งแต่วินาทีที่ 5 ถึง 15                                                             |
| lost-answers            | วินาทีที่ 5 ถึง 15 payment provider ตัดเงินแล้วตัดสายไปโดยไม่ตอบ                                          |
| crash                   | `kill -9` โค้ดส่วน inventory ที่วินาทีที่ 8 แล้วเปิดใหม่ที่วินาทีที่ 13 ฝั่ง monolith หมายถึงทั้ง process |
| duplicates              | ทุก HTTP request ถูกส่งซ้ำสองครั้งพร้อมกัน และฝั่ง microservices ทุก event ถูก publish ซ้ำสองครั้ง        |

## ผลลัพธ์

กรณีปกติ monolith ทำออเดอร์ต่อวินาทีได้ 2 ถึง 3.5 เท่า และตอบเร็วกว่าครึ่งหนึ่ง เพราะออเดอร์ฝั่ง event-driven ต้องผ่านสี่ทอดก่อนจะยืนยันได้ (transaction, outbox poll, broker ทุกทอด) ถึง POST จะตอบกลับเร็วกว่า (p95 8 ถึง 57 ms) แต่ก็แค่ทำให้ลูกค้าเริ่มรอเร็วขึ้นเท่านั้น

ถ้าคอขวดอยู่ที่ API ของคนอื่น สถาปัตยกรรมไม่ช่วยเรื่อง throughput เลย ตอน payment provider ใช้ 2 วินาที ทุกแบบทำได้ราว 15 ออเดอร์ต่อวินาทีกับลูกค้า 32 คน และลูกค้ารอ 2.1 ถึง 2.6 วินาที

ตอนแย่งซื้อของ hot-item ทุกแบบขายได้ 100 กล่องพอดี และใน scenario duplicates ไม่มีใครโดนตัดเงินซ้ำ

### เมื่อมี network คั่นกลาง

| ออเดอร์ต่อวินาที        | Monolith | Monolith + เลื่อนตัดเงิน | Microservices |
| ----------------------- | -------: | -----------------------: | ------------: |
| 16 คน ไม่มีดีเลย์       |      288 |                      281 |           124 |
| 16 คน ดีเลย์ 1 ms ต่อขา |       98 |                       92 |            53 |
| 64 คน ไม่มีดีเลย์       |    1,077 |                      849 |           310 |
| 64 คน ดีเลย์ 1 ms ต่อขา |       86 |                       89 |            79 |

microservices ผ่านหลายทอดกว่า แต่ monolith กลับเสีย throughput มากกว่า และเพิ่มลูกค้าจาก 16 เป็น 64 คนก็ไม่ได้ออเดอร์เพิ่ม แปลว่ามีคิวอยู่ตรงไหนสักแห่ง

คิวนั้นคือแถวสต็อก transaction ล็อกแถวไว้ แล้วยังต้องวิ่งไปกลับฐานข้อมูลอีกหลายรอบกว่าจะ commit คนที่ต้องการสินค้าเดียวกันจึงต้องรอ และโหลดชุดนี้มีสินค้าแค่ไม่กี่ตัว [harness/lock-waits.ts](harness/lock-waits.ts) ใช้พิสูจน์เรื่องนี้ โดยให้หนึ่งออเดอร์มีสินค้าชิ้นเดียว ดีเลย์ 1 ms ต่อขา และลูกค้า 64 คน ตอนมีสินค้าให้เลือก 3 ตัว monolith ทำได้ราว 215 ออเดอร์ต่อวินาที และมี connection ติดรอล็อกเฉลี่ย 10 จาก 20 เส้น พอให้แต่ละออเดอร์มีแถวสต็อกของตัวเอง ทำได้ราว 415 และไม่มีใครรอล็อกเลย ส่วนตอนไม่มีดีเลย์ทำได้ราว 1,100 ทั้งสองแบบ ออเดอร์ในตารางข้างบนมีสินค้า 1 ถึง 3 รายการ จึงถือล็อกมากกว่าและช้ากว่านี้

ดังนั้นก่อนจะเชื่อ benchmark ที่รันในเครื่อง ให้วัดโดยมีระยะห่างจากฐานข้อมูลใกล้เคียงของจริงก่อน และให้ช่วงที่ล็อกแถวยอดนิยมวิ่งไปกลับน้อยรอบที่สุด

### ตอนที่ระบบพัง

![payment provider ล่ม 10 วินาที](docs/charts/outage.svg)

ตอน payment provider ล่ม monolith แบบธรรมดาทำตามที่การเรียกแบบ synchronous ควรเป็น คือลองสามครั้งในราว 0.45 วินาที แล้วปฏิเสธออเดอร์ด้วย `PAYMENT_UNAVAILABLE` ออกมา 336 ออเดอร์ โดยลูกค้าแต่ละคนได้คำตอบภายในราวครึ่งวินาที อีกสองแบบเก็บออเดอร์ไว้เป็น PENDING แล้ว retry แบบ backoff ไม่มีใครถูกปฏิเสธ ลูกค้า 16 คนต้องรอนานสุด 12 ถึง 13 วินาที และทุกออเดอร์ได้รับการยืนยัน หลัง provider กลับมาต้องใช้อีก 2 ถึง 3 วินาทีกว่าจะตามทัน เพราะ backoff

ใน scenario lost-answers ตัว monolith เห็นอาการเหมือนกันทุกอย่าง และนั่นคือปัญหา มันปฏิเสธ 336 ออเดอร์เท่าเดิม แต่รอบนี้เงินถูกตัดไปแล้ว อีกสองแบบปลอดภัยเพราะลองใหม่ด้วย idempotency key เดิม provider จึงคืนรายการเดิมให้แทนที่จะตัดซ้ำ API แบบ synchronous ที่ต้องตอบว่าได้หรือไม่ได้ทันทีไม่มีคำตอบที่ถูกในกรณีนี้ ต้องมีคำตอบที่สามคือ "ยังไม่รู้"

![kill -9 โค้ดส่วน inventory](docs/charts/crash.svg)

kill monolith ไม่ว่าแบบไหนคือทุกอย่างหยุดหมด request ล้มเหลวราว 1,700 ตัวช่วงที่ process หายไป ออเดอร์ที่ค้างอยู่กลางการจ่ายเงินถูก recovery job เก็บจบใน 5 ถึง 9 วินาทีหลังเปิดใหม่ ส่วนการ kill เฉพาะ inventory service ไม่มี request ไหนล้มเลย แต่การยืนยันออเดอร์หยุดทุกคน เพราะทุกออเดอร์ต้องใช้สต็อก ลูกค้า 16 คนรอนานสุด 10.1 วินาที ช่วงที่ยังช้าหลังเปิดใหม่คือผลของ `ack_wait` ใน JetStream ข้อความที่ process ตายถือค้างไว้จะถูกส่งใหม่หลัง 10 วินาที (ค่า default ของ NATS คือ 30 วินาที) จะนานแค่ไหนขึ้นกับจังหวะที่ kill ในสามรอบนี้ เวลารอนานสุดอยู่ระหว่าง 5.6 ถึง 10.1 วินาที

### ต้นทุนในการรันและการแก้

|                                                    | Monolith | Microservices |
| -------------------------------------------------- | -------: | ------------: |
| TypeScript ของตัวเอง (ไม่นับบรรทัดว่างและ comment) |      458 |           693 |
| โค้ดที่ใช้ร่วมกัน                                  |      403 |           403 |
| ตัวที่ต้อง deploy                                  |        1 |             5 |
| Container ใน docker-compose                        |        3 |             8 |
| Environment variable ของแอป                        |        3 |            16 |
| ฐานข้อมูล / broker                                 |    1 / 0 |         4 / 1 |
| เวลา cold start ทุก process                        |   514 ms |        907 ms |
| เพิ่ม discount code: ไฟล์ / บรรทัดที่แก้           |   3 / 51 |        4 / 69 |

ใน 458 บรรทัดของ monolith เป็นส่วนเลื่อนตัดเงิน 75 บรรทัด การเพิ่ม discount code ([exercises/discount-code](exercises/discount-code)) อยู่ใน context เดียวทั้งสองฝั่ง ผลต่างเลยไม่มาก CI จะ apply patch ทั้งสองแล้วรัน contract test ทุกครั้ง patch จึงไม่ตกยุค งานที่ข้าม context เป็น exercise ถัดไปที่ควรเพิ่ม

ค่าใช้จ่าย cloud ต่อเดือนโดยประมาณ สำหรับ production ขนาดเล็กที่มีตัวสำรอง คิดจาก[ราคาของ DigitalOcean](https://www.digitalocean.com/pricing/droplets) (เช็กเมื่อ 3 ตุลาคม 2026) ที่ 1 USD = 33.5 บาท (อัตราตลาดวันที่ 2 ตุลาคม 2026)

|                                                                                                |                Monolith |                     Microservices |
| ---------------------------------------------------------------------------------------------- | ----------------------: | --------------------------------: |
| เครื่องแอป                                                                                     |    2 × 2 vCPU/4 GB: $48 | 5 service × 2 × 1 vCPU/2 GB: $120 |
| Broker                                                                                         |                   ไม่มี |         NATS 3 × 1 vCPU/2 GB: $36 |
| [Managed PostgreSQL](https://www.digitalocean.com/pricing/managed-databases) primary + standby |    2 vCPU/4 GB: $121.80 | cluster เดียว 4 database: $121.80 |
| รวม                                                                                            | **$169.80 ≈ 5,690 บาท** |           **$277.80 ≈ 9,310 บาท** |

ตัวเลขนี้เป็นการประมาณจากสมมติฐาน ไม่ได้วัดจริง ขนาดเครื่องเป็นการเดาสำหรับระบบ HA ขนาดเล็ก ไม่นับ load balancer กับค่า bandwidth เพราะทั้งสองแบบต้องใช้เท่ากัน และถ้าให้แต่ละ service มี database cluster ของตัวเอง ฝั่ง microservices จะขึ้นไปราว $400 (13,390 บาท) สำหรับทีมส่วนใหญ่ ต้นทุนที่หนักกว่าคือคน ทั้ง on-call ดูแล 8 container กับ broker การ trace ข้าม service และโค้ด saga เอง

## ควรเลือกแบบไหน

| ถ้าเป็นแบบนี้                                                       | เอียงไปทาง                                  |
| ------------------------------------------------------------------- | ------------------------------------------- |
| ทีมเดียว คนไม่ถึงราว 10 คน                                          | Modular monolith                            |
| งานส่วนใหญ่แก้อยู่ในส่วนเดียวของระบบ                                | แบบไหนก็ได้ แต่ monolith ถูกกว่า            |
| มีหลายทีมที่ต้อง deploy แยกกัน                                      | Microservices                               |
| ออเดอร์หายตอนระบบล่มแพงกว่าการยืนยันช้า                             | Monolith + เลื่อนตัดเงิน หรือ event-driven  |
| ลูกค้าต้องได้คำตอบทันทีว่าได้หรือไม่ได้ (checkout, จองตั๋ว)         | Monolith แต่ต้องตามเช็กรายการที่ไม่ได้คำตอบ |
| มีส่วนหนึ่งที่ต้อง scale หรือพังแยกจากส่วนอื่น                      | แยกเฉพาะส่วนนั้นเป็น service                |
| ยังไม่มี tracing ไม่มี on-call ไม่มีใครเคยดูแล broker บน production | Modular monolith                            |

สิ่งที่ตัวเลขชุดนี้สนับสนุน คือเริ่มจาก modular monolith คุมขอบเขตของ module ให้เข้ม (ห้ามเข้าไปอ่านเขียนตารางของ module อื่น) แล้วทำแบบเลื่อนได้เฉพาะการเรียก API ของคนอื่นที่คำตอบห้ามหาย ค่อยแยก service ออกมาเมื่อมีทีมหรือความต้องการเรื่อง scale มาขอ ไม่ใช่ก่อนหน้านั้น

## ข้อจำกัด

- ทุกอย่างรันบนโน้ตบุ๊กเครื่องเดียว ฐานข้อมูล broker Node 8 process และตัวยิงโหลดแย่ง CPU กันเอง ผลหลักไม่มีดีเลย์ของ network ส่วนรอบที่ใช้ `--net` เพิ่มดีเลย์คงที่ 1 ms ต่อขา ไม่จำลอง packet หาย, jitter หรือ bandwidth จำกัด
- สามรอบต่อ scenario พอให้เห็นว่าตัวเลขแกว่งแค่ไหน แต่น้อยเกินไปสำหรับ confidence interval
- โหลดสั่งสินค้าแค่ไม่กี่ตัว แถวสต็อกจึงแย่งกันหนักกว่าร้านที่มีสินค้าเยอะ
- monolith รันเป็น Node process เดียว ถ้ารันหลาย replica หลัง load balancer throughput จะสูงขึ้น ซึ่งก็เป็นจริงกับ microservice แต่ละตัวเหมือนกัน
- การถาม provider ก่อนยอมแพ้ทำให้ช่องโหว่แคบลงแต่ไม่ได้ปิด ถ้าคำขอตัดเงินไปถึงหลังจาก provider ตอบว่าไม่มีรายการ เงินก็ยังถูกตัดได้ และยังไม่มี scenario ไหนทดสอบกรณีนี้ ระบบจริงต้องกระทบยอดกับข้อมูลของ provider เป็นประจำด้วย
- outbox relay poll ทุก 10 ms ถ้าใช้ LISTEN/NOTIFY จะลด latency ต่อทอดได้
- ทุกแบบใช้โค้ดร่วมกัน exercise เรื่องการแก้โค้ดจึงเข้าข้าง microservices มากกว่าการแยก repo จริง
- ตารางค่าใช้จ่ายเป็นการประมาณตามที่อธิบายไว้

เหตุผลเบื้องหลังการออกแบบ lab อยู่ใน [docs/decisions](docs/decisions) และมีบทความเล่าผลของ scenario lost-answers: [ไม่ได้คำตอบ ไม่ได้แปลว่าไม่ได้ตัดเงิน](docs/articles/no-answer-is-not-no-charge.th.md)

## ร่วมพัฒนา

สิ่งที่มีประโยชน์ที่สุดคือสถาปัตยกรรมแบบใหม่ เช่น microservices ที่เรียกกันผ่าน HTTP, Kafka หรือ serverless วิธีเพิ่ม variant, scenario และ exercise อยู่ใน [CONTRIBUTING.md](CONTRIBUTING.md) ถ้าแชร์ตัวเลข ช่วยบอกสเปกเครื่องด้วย

## License

[MIT](LICENSE)
