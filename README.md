# The Café Dilemma: bản nhiều người chơi

Trò chơi mô phỏng cho workshop "Inside the E-wallet" của RMIT FinTech Club. Mọi số liệu và đề nghị hợp tác đều là giả định, không phải giá thật của MoMo, và workshop không do MoMo tài trợ.

Đang chạy tại:

- Người chơi: https://sprightly-sprinkles-f800ac.netlify.app (hoặc quét mã QR trên màn hình host)
- Ban tổ chức: https://sprightly-sprinkles-f800ac.netlify.app/host (hoặc `/host.html`)
- Server: https://cafe-dilemma-server.onrender.com

Mỗi lần đẩy code lên nhánh `main`, Render và Netlify tự cập nhật.

## Hai giao diện

- **Màn hình ban tổ chức** (`host.html`): tạo phòng, mã QR, chia đội, điều khiển từng round, đồng hồ, simulator. Đây cũng là màn hình chiếu lên projector.
- **Điện thoại người chơi** (`index.html`): nhập tên, nhận đội và vai, rồi làm việc của vai mình ở từng round.

## Luồng chơi

Thanh trên cùng của trang host có sáu bước: **Teams, Round 1, Round 2, Round 3, Round 4, Debrief**. Bấm bước nào cũng được, không phải chờ đồng hồ. Nút ▶ / ⏸ / ↺ cạnh đồng hồ để chạy, dừng, đặt lại.

| Bước | Màn hình host | Điện thoại |
|---|---|---|
| Phòng chờ | Mã QR, danh sách tên, chọn số đội, nút Start | Nhập tên, Join, chờ |
| Teams | Bảng đội và vai. Xếp người vào trễ. | Số đội, vai của mình, tên đồng đội |
| Round 1 | Tình huống, đề nghị của MoMo, số liệu và ba lựa chọn trên cùng một màn hình. Đồng hồ 4 phút chạy khi bấm ▶. | Đọc tình huống, chạm A/B/C để đề xuất. Business Manager bấm Lock in để chốt. |
| Round 2 | Cả ba loại thẻ kèm mô tả, tên đội dưới thẻ mình rút được. Host bốc thẻ cho từng đội. | Thẻ úp, tự lật khi host bốc tới đội mình. Cả đội thấy thẻ và quyết định ban đầu. |
| Round 3 | Bảng tiến độ từng đội, mở xem phiếu của đội bất kỳ, in phiếu giấy | Phiếu Business Decision Sheet: mỗi vai điền phần của mình, Manager chốt quyết định cuối |
| Round 4 | Chọn 4 đội pitch, đồng hồ 60 giây (không có đồng hồ cả round), Start / Pause / Reset / Next Team, âm báo hết giờ | Đội đang pitch, đồng hồ, bốn phần của bài pitch. Đội pitch thấy phiếu của mình làm ghi chú. |
| Debrief | Simulator lợi nhuận (thanh trượt 0 đến 5 đơn, biểu đồ, cách tính), rồi ba câu hỏi cho diễn giả và nút **Start a new game** | Khoảng lời lỗ ứng với thẻ của đội mình, bảng sáu trường hợp, rồi câu takeaway |

Chi tiết từng round:

- **Round 1.** Ai cũng đề xuất được, cả đội thấy tên nhau dưới từng lựa chọn. Chỉ Business Manager chốt, và đổi lại được cho tới khi host bấm **Close Round 1**. Khi round còn mở, host chỉ thấy đội nào đã chốt (dấu ✓), không thấy chọn gì.
- **Round 2.** Bộ bài được xáo một lần lúc bấm Start: 3 Low, 4 Moderate, 3 High Demand. Mỗi đội đúng một thẻ, rút không hoàn lại, không rút lại được. Chỉ host bốc: **Draw card for Team N** cho từng đội, hoặc **Deal all remaining cards** để chia hết một lần. Điện thoại không có nút bốc. Đội nào đã có thẻ thì quyết định ban đầu bị khóa. Khi mọi đội có thẻ, đồng hồ thảo luận 4 phút tự chạy.
- **Round 3.** Vào round thì đồng hồ 4 phút tự chạy. Số đội, quyết định ban đầu và thẻ thị trường tự điền, không sửa được. Phân công trên phiếu: Manager chốt quyết định cuối, viết lý do chính và rủi ro lớn nhất; Finance viết tác động tài chính; Marketing viết lợi ích kinh doanh; Operations viết chỉ số cần theo dõi. Cả đội thấy phiếu cập nhật ngay khi có người gõ. **Close Round 3** thì khóa phiếu và hiện quyết định cuối của các đội.
- **Round 4.** Bấm tên đội để chọn thứ tự pitch (tối đa 4). Không có bảng xếp hạng, không chọn đội thắng.
- **Debrief.** Lời lỗ và điểm hòa vốn chỉ xuất hiện ở bước này.

Host ghi thay được quyết định cho một đội ở Round 1 (bấm tên đội ở thanh dưới) và Round 3 (bấm dòng của đội), dùng khi đội quyết trên giấy hoặc Business Manager mất mạng. Không quyết định nào bị chấm đúng sai.

## Nhiều phòng

- Tạo bao nhiêu phòng cũng được. Mỗi phòng là một ván riêng: mã phòng, người chơi, đội, bộ bài và đồng hồ riêng, không ảnh hưởng nhau.
- Khi đang ở trong một phòng, bấm ô **Room XXXX ▾** trên thanh trên cùng để xem danh sách phòng, mở phòng khác, **Create a new room** hoặc **Close this room**.
- Phòng cũ vẫn mở, người chơi vẫn giữ chỗ khi bạn sang phòng khác. Muốn chạy hai phòng cùng lúc thì mở mỗi phòng trong một tab (địa chỉ có dạng `host.html?room=MÃ`).
- Mở `host.html` không kèm mã sẽ thấy danh sách các phòng đang mở trên máy này và nút tạo phòng mới.
- Danh sách phòng lưu trong trình duyệt của máy host, tự bỏ phòng quá 24 giờ. **Remove from list** chỉ xóa khỏi danh sách, không đóng phòng.
- Server cho tối đa 100 phòng cùng lúc và tự xóa phòng không ai kết nối sau 6 giờ.

## Chơi ván mới

Ở màn cuối (câu hỏi cho diễn giả) có nút **Start a new game**:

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
| Cả ván chơi với 8 điện thoại (2 đội), từ Round 1 tới Debrief | 24/24 đạt |
| Round 1: tình huống và lựa chọn chung một màn hình; đồng hồ khớp giữa host và điện thoại; chỉ Manager chốt được; host ghi thay | Đạt |
| Round 2: Manager rút thẻ trên điện thoại; rút lần hai bị từ chối; host rút thay; đồng hồ tự chạy khi đủ thẻ; quyết định ban đầu bị khóa sau khi có thẻ | Đạt |
| Bộ bài luôn đúng 3 Low, 4 Moderate, 3 High; với 10 đội chia hết 10 thẻ, không trùng | Đạt |
| Round 3: ba ô tự điền không sửa được; mỗi vai chỉ sửa được phần của mình; đồng đội thấy ngay; sau khi đóng round thì khóa | Đạt |
| Round 4: thứ tự pitch, đồng hồ 60 giây khớp trên host và điện thoại, Pause, Next Team | Đạt |
| Debrief: sáu kết quả khớp bảng (−20.000 / −500 / +19.000 / +38.500 / +58.000 / +77.500), điện thoại hiện theo host | Đạt |
| Round 1 tới Round 4 không lộ số liệu lời lỗ hay điểm hòa vốn; không có bảng xếp hạng hay chấm đúng sai | Đạt |
| Tải lại trang và tắt/bật lại server giữa ván: giữ nguyên bước, thẻ, phiếu, thứ tự pitch | Đạt |
| Mọi màn hình host vừa khung 1280 × 720, không phải cuộn | Đạt |
| Nhiều phòng: tạo phòng mới khi phòng cũ đang chơi, hai phòng chạy song song ở hai tab, tạo liền 7 phòng, đóng một phòng không ảnh hưởng phòng khác | 7/7 đạt |

Chưa kiểm tra được từ đây: 40 điện thoại thật qua Wi-Fi trường hoặc 4G, quét QR bằng camera thật, âm báo hết giờ, in phiếu từ trình duyệt, và Safari trên iPhone. Nên chạy thử một lần với 5 đến 10 máy thật trước hôm workshop.

Chạy lại kiểm tra luật chia vai và bộ bài: `cd server && npm test`.
