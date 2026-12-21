# The Café Dilemma: bản nhiều người chơi

Trò chơi mô phỏng cho workshop "Inside the E-wallet" của RMIT FinTech Club. Mọi số liệu và đề nghị hợp tác đều là giả định, không phải giá thật của MoMo, và workshop không do MoMo tài trợ.

Đang chạy tại:

- Người chơi: https://sprightly-sprinkles-f800ac.netlify.app (hoặc quét mã QR trên màn hình host)
- Ban tổ chức: https://sprightly-sprinkles-f800ac.netlify.app/host (hoặc `/host.html`)
- Server: https://cafe-dilemma-server.onrender.com

Mỗi lần đẩy code lên nhánh `main`, Render và Netlify tự cập nhật.

## Hai giao diện

- **Màn hình ban tổ chức** (`host.html`): tạo phòng, mã QR, chia đội, điều khiển từng round, đồng hồ, bảng kết quả. Đây cũng là màn hình chiếu lên projector.
- **Điện thoại người chơi** (`index.html`): nhập tên, nhận đội và vai, rồi làm việc của vai mình ở từng round.

## Luồng chơi

Cả ván dài khoảng 25 phút: 4 round, mỗi round là **một tuần** của quán và dài 3 phút, rồi 5 phút pitch và 5 phút debrief. Thanh trên cùng của trang host có bảy bước: **Teams, Round 1, Round 2, Round 3, Round 4, Pitch, Debrief**. Bấm bước nào cũng được, không phải chờ đồng hồ, nên khi demo ngắn chỉ cần bấm qua nhanh. Nút ▶ / ⏸ / ↺ cạnh đồng hồ để chạy, dừng, đặt lại.

Đội quyết định ba lần, ở Round 1, 3 và 4: **A (không dùng MoMo)**, **B (dùng MoMo)** hay **C (chạy thử)**. Quyết định ở Round 1 áp dụng cho cả tuần 1 và tuần 2; Round 2 chỉ để nhận thẻ thị trường và xem kết quả tuần 2, không chọn lại. Không có phần gõ chữ. Thành viên chạm để đề xuất, chỉ Business Manager chốt. Đội nào không chốt thì giữ quyết định của tuần trước (Round 1 mặc định là A).

| Bước | Điều mới của tuần | Màn hình host | Điện thoại |
|---|---|---|---|
| Phòng chờ | | Mã QR, danh sách tên, chọn số đội, nút Start | Nhập tên, Join, chờ |
| Teams | | Bảng đội và vai. Xếp người vào trễ. | Số đội, vai của mình, tên đồng đội |
| Round 1 (tuần 1) | Tình huống và đề nghị của MoMo, phí 1% | Tình huống, số liệu, ba lựa chọn. Đồng hồ 3 phút chạy khi bấm ▶. | Chạm A/B/C, Manager bấm Lock in |
| Round 2 (tuần 2) | Tin "Rush hour" và thẻ thị trường | Tin, ba loại thẻ, tên đội dưới thẻ của mình. Host bốc thẻ. | Thẻ tự lật khi host bốc tới đội mình, kèm kết quả tuần 2 theo quyết định ở Round 1. Không chọn lại. |
| Round 3 (tuần 3) | Đội chọn trước; khi host đóng round mới báo phí tăng từ 1% lên 2%, và tuần 3 tính theo 2% | Tin, bảng các đội với quyết định những tuần trước | Giữ hay đổi |
| Round 4 (tuần 4) | QR ngân hàng cũng xác nhận ngay | Như Round 3 | Quyết định tuần cuối |
| Pitch | | Chọn tối đa 4 đội, đồng hồ 60 giây, Start / Pause / Reset / Next Team, âm báo hết giờ | Đội đang pitch, đồng hồ, bốn phần của bài pitch; đội pitch thấy bốn quyết định của mình |
| Debrief | | Nút **Reveal real demand and results**, bảng kết quả các đội, nút **Start a new game** | Nhu cầu thật, kết quả từng tuần và tổng bốn tuần của đội mình |

Cách tính kết quả (công thức chỉ hiện ở Debrief; kết quả từng tuần của đội hiện trên điện thoại của đội ngay khi host đóng round đó):

- Mỗi thẻ thị trường có một **nhu cầu thật** nằm trong khoảng của thẻ (Low 0 hoặc 1, Moderate 2 hoặc 3, High 4 hoặc 5 đơn thêm mỗi ngày), server chọn ngẫu nhiên lúc bốc thẻ. Màn hình host giấu con số này tới Debrief.
- Một ngày có MoMo: `(nhu cầu thật + đơn rush hour) × 20.000 − (40 + nhu cầu thật + đơn rush hour) × 50.000 × phí`.
- Tuần 1 là tuần ra mắt: chỉ có 40 đơn cũ chuyển sang MoMo, chưa có đơn mới, nên B = −140.000 đồng và C = −145.000 đồng cho mọi đội. Tuần 2: phí 1%, có đơn theo thẻ và rush hour +1 đơn. Tuần 3: phí 2%, rush hour +1 đơn. Tuần 4: phí 2%, hết lợi thế rush hour.
- A = 0. B = con số trên. Kết quả tuần = một ngày × 7. C là chạy thử ở quy mô một nửa: bằng một nửa kết quả của B rồi trừ 5.000 đồng cho mỗi tuần chạy thử, và đội được biết nhu cầu thật của mình ở round sau. C chỉ là bước đầu vào MoMo: chọn được ở Round 1, hoặc ở Round 3 nếu đội đã chọn A ở Round 1; Round 4 chỉ còn A hoặc B. Chạy thử hết hạn mà đội không chốt gì thì quán quay về không dùng MoMo.

Chi tiết:

- **Khi round còn mở**, host chỉ thấy đội nào đã chốt, không thấy chọn gì. **Close Round** thì hiện quyết định. Host ghi thay được quyết định cho một đội (bấm tên đội hoặc dòng của đội).
- **Round 2.** Bộ bài được xáo một lần lúc bấm Start: 3 Low, 4 Moderate, 3 High Demand. Mỗi đội đúng một thẻ, không rút lại. Chỉ host bốc: **Draw card for Team N** hoặc **Deal all remaining cards**. Round này không có quyết định. Khi mọi đội có thẻ, đồng hồ 3 phút tự chạy. Round 3 và 4 thì đồng hồ tự chạy khi vào round.
- **Pitch.** Không có bảng xếp hạng, không chọn đội thắng.
- **Debrief.** Bảng liệt kê các đội theo số đội, không xếp hạng, không chấm đúng sai và không hiện câu hỏi nào. Mọi con số là giả định, không phải biểu phí thật của MoMo.

## Nhiều phòng

- Tạo bao nhiêu phòng cũng được. Mỗi phòng là một ván riêng: mã phòng, người chơi, đội, bộ bài và đồng hồ riêng, không ảnh hưởng nhau.
- Khi đang ở trong một phòng, bấm ô **Room XXXX ▾** trên thanh trên cùng để xem danh sách phòng, mở phòng khác, **Create a new room** hoặc **Close this room**.
- Phòng cũ vẫn mở, người chơi vẫn giữ chỗ khi bạn sang phòng khác. Muốn chạy hai phòng cùng lúc thì mở mỗi phòng trong một tab (địa chỉ có dạng `host.html?room=MÃ`).
- Mở `host.html` không kèm mã sẽ thấy danh sách các phòng đang mở trên máy này và nút tạo phòng mới.
- Danh sách phòng lưu trong trình duyệt của máy host, tự bỏ phòng quá 24 giờ. **Remove from list** chỉ xóa khỏi danh sách, không đóng phòng.
- Server cho tối đa 100 phòng cùng lúc và tự xóa phòng không ai kết nối sau 6 giờ.

## Chơi ván mới

Ở màn Debrief có nút **Start a new game**:

- Phòng cũ đóng, phòng mới mở với mã và QR mới. Nội dung, số liệu và luật y như cũ; bộ bài được xáo lại khi bấm Start.
- Điện thoại đang ở phòng cũ hiện nút **Join the new game**, bấm một lần là vào phòng mới với tên cũ. Điện thoại mất mạng lúc đó cũng được chuyển sang khi nối lại.
- Người mới thì quét QR mới như bình thường.

Muốn giữ phòng cũ mà vẫn mở thêm ván khác thì dùng **Create a new room** trong ô Room.

## Luật chia đội và vai

- Tự động khoảng 4 người một đội, tối đa 10 đội. Host chỉnh số đội bằng nút − / +.
- Đội 4 người: mỗi người một vai. Đội 3 người: Business Manager kiêm Operations. Đội 2 người: thêm Finance kiêm Marketing.
- Đội 5 người trở lên: người dư nhận thêm Marketing, rồi Finance, Operations.
- Mỗi đội luôn có đúng một Business Manager.
- Người vào sau khi Start sẽ chờ. Host vào bước Teams bấm **Add them to teams** để xếp vào đội ít người nhất.

## Khi mất kết nối

- Điện thoại khóa màn hình hoặc tải lại trang: tự vào lại đúng chỗ, giữ nguyên đội, vai và mọi thứ đã làm.
- Trang host tải lại: tự vào lại đúng phòng.
- Server Render khởi động lại giữa chừng: trang host tự dựng lại cả ván chơi với cùng mã phòng, điện thoại tự nối lại sau vài giây.
- Gói miễn phí của Render ngủ sau 15 phút không có kết nối và cần khoảng một phút để thức. Mở trang host trước giờ chơi vài phút.

## Gắn tên miền riêng

1. Mua tên miền, ví dụ `cafedilemma.vn`.
2. Trên Netlify: vào site → **Domain management** → **Add a domain**, nhập tên miền, làm theo hướng dẫn trỏ DNS. Netlify tự cấp HTTPS.
3. Báo tên miền để thêm vào biến `ALLOWED_ORIGINS` của server trên Render, dạng `https://cafedilemma.vn,https://www.cafedilemma.vn` (giữ cả địa chỉ Netlify cũ). Thiếu bước này thì trang trên tên miền mới không kết nối được server.
4. Mã QR tự dùng tên miền đang mở trang host, không cần sửa gì thêm.

## Máy chủ luôn thức

Gói miễn phí của Render ngủ sau 15 phút không dùng. Muốn máy chủ luôn sẵn sàng thì đổi compute plan của dịch vụ `cafe-dilemma-server` từ Free sang gói trả phí nhỏ nhất (0.5 CPU / 512 MB, trước đây gọi là Starter) trong bảng điều khiển Render. Gói trả phí chạy liên tục, không ngủ. Không cần sửa code.

## Cài đặt

| Thư mục / file | Dùng để làm gì | Đặt ở đâu |
|---|---|---|
| `web/` | Trang người chơi, trang host | Netlify (`netlify.toml` đã khai báo) |
| `web/config.js` | Địa chỉ server (`SERVER_URL`) | Netlify |
| `server/` | Server Node.js giữ phòng chơi và đồng bộ các máy | Render |

Biến môi trường trên Render:

- `ALLOWED_ORIGINS` (đang bật): chỉ các trang trong danh sách kết nối được. Đổi tên site Netlify thì phải sửa biến này.
- `HOST_PIN` (đang tắt): mã PIN mà trang host phải nhập mới tạo được phòng. Không đặt thì ai có link `host.html` cũng tạo được phòng riêng.

Chạy thử trên laptop, không cần internet (Node.js 18 trở lên):

```
cd server
npm install
npm start
```

Mở `http://localhost:3000/host.html`. Khi chạy trên máy, đổi `SERVER_URL` trong `web/config.js` thành `''`. Điện thoại cùng Wi-Fi quét QR là vào được.

## Đã kiểm tra gì

Chạy server trên máy thử, một trang host và các điện thoại giả lập bằng trình duyệt.

| Phần | Kết quả |
|---|---|
| Phòng chờ và chia vai với 40 người (4 trình duyệt và 36 kết nối giả lập): Join, tên trùng, sai mã, chia 10 đội đủ 4 vai, vào trễ, xóa người, Close room | 17/17 đạt |
| Cả ván chơi với 8 điện thoại (2 đội), từ Round 1 tới Debrief, rồi Start a new game, rồi phòng 10 đội | 26/26 đạt |
| Mỗi round: đồng hồ 3 phút khớp giữa host và điện thoại; chỉ Manager chốt được; host không thấy đáp án khi round còn mở; host ghi thay | Đạt |
| Round 2: chỉ host bốc thẻ; đội chỉ chốt sau khi có thẻ; nhu cầu thật nằm trong khoảng của thẻ và không lộ ra; đội đã chạy thử thấy nhu cầu thật của mình | Đạt |
| Đội không chốt thì giữ quyết định tuần trước | Đạt |
| Round 3 và 4: tin mới hiện trên cả hai màn hình, phí đổi thành 2%, đồng hồ tự chạy | Đạt |
| Pitch: thứ tự pitch, đồng hồ 60 giây khớp, bốn quyết định của đội làm ghi chú | Đạt |
| Đóng round nào thì đội thấy kết quả tuần đó trên điện thoại; trước Debrief không lộ công thức, điểm hòa vốn và nhu cầu thật; màn hình host không hiện kết quả | Đạt |
| Debrief: kết quả ẩn tới khi host bấm Reveal; số trên host và điện thoại khớp với cách tính ở trên; không xếp hạng, không câu hỏi | Đạt |
| Tải lại trang và tắt/bật lại server giữa ván: giữ nguyên bước, thẻ, quyết định, kết quả | Đạt |
| Mọi màn hình host vừa khung 1280 × 720 với 2 đội và 10 đội | Đạt |
| Nhiều phòng: tạo phòng mới khi phòng cũ đang chơi, hai phòng song song, tạo liền 7 phòng, đóng một phòng không ảnh hưởng phòng khác | 7/7 đạt |
| Điện thoại còn nhớ phòng cũ đã đóng: không kẹt ở "Reconnecting" | 8/8 đạt |

Chưa kiểm tra được từ đây: 40 điện thoại thật qua Wi-Fi trường hoặc 4G, quét QR bằng camera thật, âm báo hết giờ, và Safari trên iPhone. Nên chạy thử một lần với 5 đến 10 máy thật trước hôm workshop.

Chạy lại kiểm tra luật chia vai và bộ bài: `cd server && npm test`.
