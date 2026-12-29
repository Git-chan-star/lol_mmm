#include "capture.h"
// Integration test captures only this test's own generated colour swatches.
int main(){
    init_apartment(apartment_type::single_threaded);
    check_hresult(MFStartup(MF_VERSION));
    HWND h=CreateWindowExW(0,L"STATIC",L"Mad Recorder - capture test",
        WS_OVERLAPPEDWINDOW,50,50,640,360,nullptr,nullptr,GetModuleHandle(nullptr),nullptr);
    if(!h)return 2;
    ShowWindow(h,SW_SHOWNOACTIVATE);
    Job j;
    j.window=h;j.pid=GetCurrentProcessId();j.wantAudio=true;
    j.path=fs::absolute(L"test-window.mp4");
    std::thread capture(&Job::run,&j);
    for(int n=0;n<360 && !j.done && j.seconds.load()<2;n++){
        MSG msg;
        while(PeekMessage(&msg,nullptr,0,0,PM_REMOVE)) DispatchMessage(&msg);
        HDC dc=GetDC(h);
        RECT r{0,0,640,360};
        auto brush=CreateSolidBrush(RGB(10+n%160,25,48));
        FillRect(dc,&r,brush);
        DeleteObject(brush);
        SetTextColor(dc,RGB(192,255,57));SetBkMode(dc,TRANSPARENT);
        TextOutW(dc,32+n%400,155,L"Mad Movie Recorder | Capture Test",33);
        ReleaseDC(h,dc);
        Sleep(34);
    }
    DestroyWindow(h);capture.join();
    setlocale(LC_ALL,".UTF8");printf("frames=%u duration=%us audio=%d hr=%08X stage=%ls\n",
        j.frames,j.seconds.load(),int(j.hasAudio),(unsigned)j.error,j.step);
    MFShutdown();
    return FAILED(j.error)||j.frames<20?1:0;
}
