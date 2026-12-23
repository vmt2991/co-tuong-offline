# Cờ Tướng Offline

Cờ Tướng hai người chơi trên cùng một thiết bị, chạy trực tiếp trong trình duyệt.

Chơi tại: https://vmt2991.github.io/co-tuong-offline/

Mở `index.html` để chơi, hoặc dùng bản GitHub Pages ở trên.

Bản GitHub Pages là PWA: vào một lần khi có mạng, sau đó tải lại và chơi
được cả khi mất mạng, hoặc cài lên màn hình chính như ứng dụng. Khi có
mạng, trang luôn lấy bản mới nhất trước nên không bị kẹt ở bản cũ.
Mở thẳng file `index.html` trên máy cũng chơi offline được, không cần
các file phụ của PWA.

## Kiểm thử luật

Chạy bộ kiểm thử luật bằng Node (không cần cài thêm gì):

```bash
node --test tests/rules.test.mjs
```

Bộ kiểm thử trích script trong `index.html` và chạy đúng mã người chơi dùng.
