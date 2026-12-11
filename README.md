# The Café Dilemma: bản nhiều người chơi

Bản này tách thành hai giao diện:

- **Màn hình ban tổ chức** (`host.html`): tạo phòng, hiện mã QR, xem ai đã vào, bấm Start để chia đội và chia vai.
- **Điện thoại người chơi** (`index.html`): quét QR, nhập tên, bấm Join, vào phòng chờ, rồi nhận đội và vai khi ban tổ chức bấm Start.

Đã có: phòng chờ, chia đội và vai, Case Briefing, Round 1 (quyết định ban đầu). Chưa có: Round 2 (thẻ thị trường), Round 3, pitching và simulator.

Đang chạy tại:

- Người chơi: https://sprightly-sprinkles-f800ac.netlify.app
- Ban tổ chức: https://sprightly-sprinkles-f800ac.netlify.app/host.html
- Server: https://cafe-dilemma-server.onrender.com (Render tự cập nhật mỗi lần đẩy code lên nhánh `main`, Netlify cũng vậy)

## Cấu trúc thư mục

| Thư mục / file | Dùng để làm gì | Đặt ở đâu |
|---|---|---|
| `web/` | Trang người chơi, trang host, giao diện | Netlify |
| `web/config.js` | Địa chỉ server. **Phải sửa sau khi có link Render** | Netlify |
| `server/` | Server Node.js giữ phòng chơi và đồng bộ các máy | Render |
| `netlify.toml` | Báo Netlify lấy thư mục `web` | gốc repo |
| `render.yaml` | Cấu hình sẵn cho Render (tùy chọn) | gốc repo |

## A. Chạy thử trên laptop (không cần internet)

Cần Node.js 18 trở lên.

```
cd server
npm install
npm start
```

Mở `http://localhost:3000/host.html`, bấm **Create a game room**. Điện thoại cùng Wi-Fi quét QR là vào được (mã QR tự dùng địa chỉ mạng nội bộ của laptop). Mở thêm vài tab `http://localhost:3000/?room=MÃ` để giả làm người chơi.

## B. Đưa lên mạng

1. **GitHub**: tạo một repo mới (ví dụ `cafe-dilemma`) và đưa toàn bộ thư mục này lên, giữ nguyên cấu trúc (`web/`, `server/`, `netlify.toml`, `render.yaml` nằm ở gốc repo).
2. **Render** (server): New, Web Service, chọn repo vừa tạo.
   - Runtime: Node
   - Build Command: `cd server && npm install`
   - Start Command: `cd server && npm start`
   - Instance type: Free. Region: Singapore.
   - Health Check Path: `/health`
   - Xong sẽ có link dạng `https://ten-dich-vu.onrender.com`. Mở link đó thấy trang Join là server đã chạy.
3. **config.js**: mở `web/config.js`, điền link Render vào `SERVER_URL`, lưu và đẩy lên GitHub.
4. **Netlify** (web): Add new site, Import an existing project, chọn cùng repo. Netlify đọc `netlify.toml` nên không cần điền gì thêm. Hoặc kéo thả thư mục `web` vào Netlify Drop.
5. **Bảo vệ (nên bật trước hôm workshop)**, đặt trong Environment của Render:
   - `HOST_PIN`: mã PIN mà trang host phải nhập mới tạo được phòng. Không đặt thì ai mở `host.html` cũng tạo phòng được.
   - `ALLOWED_ORIGINS`: link trang Netlify, ví dụ `https://cafe-dilemma.netlify.app`. Khi đặt biến này thì chỉ trang đó kết nối được vào server.

Sau bước này: người chơi vào `https://ten-site.netlify.app/?room=MÃ` (chính là mã QR), ban tổ chức vào `https://ten-site.netlify.app/host.html`.

## C. Dùng trong buổi workshop

1. Mở `host.html` trước giờ chơi vài phút. Gói miễn phí của Render ngủ sau 15 phút không có ai kết nối và mất khoảng một phút để thức dậy. Khi trang host đang mở thì server không ngủ.
2. Bấm **Create a game room**, chiếu màn hình có mã QR.
3. Người chơi quét, nhập tên, bấm Join. Tên hiện dần trên màn hình host. Bấm dấu × cạnh tên để xóa ai đó.
4. Mục **Teams**: để Auto (khoảng 4 người một đội, tối đa 10 đội) hoặc bấm − / + để tự chọn số đội.
5. Bấm **Start game and assign roles**. App chia đội và vai ngẫu nhiên, mỗi điện thoại hiện số đội, vai của mình và tên đồng đội.
6. Ai vào trễ sẽ thấy màn hình chờ. Host bấm **Add them to teams** để xếp họ vào đội ít người nhất.
7. **Back to lobby** để chia lại từ đầu. **Close room** để kết thúc.

### Case Briefing và Round 1

Sau khi chia vai, thanh trên cùng của trang host có ba bước **Teams, Briefing, Round 1**. Bấm vào bước nào cũng được, không phải chờ đồng hồ.

1. **Next: Case briefing**: màn hình host hiện tình huống, đề nghị của MoMo và số liệu. Điện thoại hiện cùng nội dung kèm đội và vai. Đồng hồ 3 phút bấm nút ▶ mới chạy.
2. **Start Round 1**: đồng hồ 4 phút tự chạy trên host và mọi điện thoại (bấm ⏸ để dừng, ↺ để đặt lại).
3. Trên điện thoại, ai cũng chạm được vào A, B hoặc C để đề xuất; cả đội thấy tên nhau dưới từng lựa chọn. **Chỉ Business Manager** có nút **Lock in** để chốt quyết định của đội, và đổi lại được cho tới khi host đóng round.
4. Màn hình host chỉ hiện đội nào đã chốt (dấu ✓), không hiện đội chọn gì, để các đội không nhìn nhau.
5. **Close Round 1**: nếu còn đội chưa chốt, host được nhắc tên các đội đó. Sau khi đóng, màn hình host hiện từng đội dưới lựa chọn của mình, điện thoại hiện quyết định của đội, và người chơi không đổi được nữa.
6. Bấm vào tên một đội ở thanh dưới cùng để host ghi quyết định thay (đội quyết trên giấy, hoặc Business Manager mất mạng). **Reopen Round 1** để mở lại.

Luật chia vai:

- Đội 4 người: mỗi người một vai (Business Manager, Finance, Marketing, Operations).
- Đội 3 người: Business Manager kiêm Operations. Đội 2 người: thêm Finance kiêm Marketing.
- Đội 5 người trở lên: người dư nhận thêm một vai Marketing, rồi tới Finance, Operations.
- Mỗi đội luôn có đúng một Business Manager.

Khi mất kết nối:

- Điện thoại khóa màn hình hoặc tải lại trang: tự vào lại đúng chỗ cũ, giữ nguyên đội và vai.
- Trang host tải lại: tự vào lại đúng phòng.
- Server Render khởi động lại giữa chừng: trang host tự dựng lại phòng với cùng mã, điện thoại tự kết nối lại trong vài giây. Nếu có đặt `HOST_PIN` và đã đóng trình duyệt thì host phải nhập lại PIN.

## D. Đã kiểm tra gì

Chạy server trên máy thử. Phần phòng chờ và chia vai: một trang host, 4 điện thoại giả lập bằng trình duyệt và 36 người chơi giả lập (tổng 40). Phần Briefing và Round 1: một trang host và 8 điện thoại giả lập (2 đội).

| Tình huống | Kết quả |
|---|---|
| Host tạo phòng, hiện QR và mã phòng | Đạt |
| Người chơi nhập tên, Join, vào phòng chờ, tên hiện trên host | Đạt |
| Tên trùng, tên trống, sai mã phòng đều bị từ chối kèm thông báo | Đạt |
| 40 người vào, mọi điện thoại thấy số người cập nhật | Đạt |
| Start chia 40 người thành 10 đội 4 người, mỗi đội đủ 4 vai | Đạt |
| Mỗi điện thoại hiện đúng đội, vai và 3 đồng đội của mình | Đạt |
| Tải lại trang người chơi vẫn giữ nguyên đội và vai | Đạt |
| Người vào trễ chờ, host xếp vào đội | Đạt |
| Host xóa người chơi, đội còn lại vẫn đủ 4 vai | Đạt |
| Host tải lại trang vẫn vào đúng phòng | Đạt |
| Tắt và bật lại server giữa game: phòng được dựng lại, điện thoại tự vào lại | Đạt |
| Back to lobby, người chơi tự rời, Close room | Đạt |
| 6 người thành 2 đội 3 người, có người kiêm 2 vai | Đạt |
| Host PIN và danh sách trang được phép kết nối | Đạt |
| Luật chia vai với mọi sĩ số từ 1 đến 80 (1.600 lần chia ngẫu nhiên) | Đạt |
| Briefing hiện trên host và điện thoại; đồng hồ khớp nhau và dừng cùng lúc | Đạt |
| Start Round 1 mở màn hình quyết định trên mọi điện thoại, đồng hồ 4 phút tự chạy | Đạt |
| Thành viên đề xuất, đồng đội thấy ngay; chỉ Business Manager chốt được | Đạt |
| Manager đổi quyết định trước khi đóng round; sau khi đóng thì bị từ chối | Đạt |
| Host thấy tiến độ nhưng không thấy đáp án cho tới khi đóng round | Đạt |
| Đóng round có cảnh báo đội chưa chốt; host ghi thay được | Đạt |
| Round 1 giữ nguyên sau khi tải lại trang và sau khi server khởi động lại | Đạt |
| Briefing và Round 1 không lộ số liệu lời lỗ hay điểm hòa vốn | Đạt |

Chưa kiểm tra được từ đây: chạy thật trên Render và Netlify, quét QR bằng camera điện thoại thật, và 40 điện thoại thật qua Wi-Fi trường hoặc 4G. Nên thử một lần với 5 đến 10 máy thật trước hôm workshop.

## Ghi chú kỹ thuật

- Dữ liệu phòng chơi nằm trong bộ nhớ của server, không có database. Tên người chơi chỉ tồn tại trong lúc phòng còn mở.
- Trang web không dùng thư viện ngoài, trừ bộ tạo mã QR `web/vendor/qrcode.js` (giấy phép MIT, đã kèm sẵn).
- Chạy lại kiểm tra luật chia vai: `cd server && npm test`.
