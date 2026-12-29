#include "capture.h"
#include <shlobj.h>
#include <shellapi.h>
#include <dwmapi.h>
#include <commctrl.h>
#include <windowsx.h>

constexpr wchar_t title[]=L"Mad Movie Recorder";
constexpr wchar_t editor[]=L"https://lolmmm.vercel.app/#make";
constexpr UINT trayMsg=WM_APP+10;
enum : int { REC=10,BOOT,AUDIO,PROFILE,OPEN,WEB,RECENT,PLAY,DEMO };
#undef small
constexpr COLORREF bg=RGB(11,12,15),panel=RGB(25,28,34),ink=RGB(246,247,249),
    dim=RGB(175,181,193),lime=RGB(192,255,57),red=RGB(255,103,104);
HWND app;
HBRUSH background=CreateSolidBrush(bg),card=CreateSolidBrush(panel);
HFONT font,bold,big,small;
HICON logo;
int dpi=96;
int px(int n){return MulDiv(n,dpi,96);}
std::unique_ptr<Job> job;
std::thread worker;
fs::path folder,ini,shortcut;
bool armed=false,finishing=false,exiting=false,testingUI=false;
DWORD ignored=0;
wstring status,details;
std::vector<fs::path> recent;
HWND ctl(int id){return GetDlgItem(app,id);}
bool checked(int id){return Button_GetCheck(ctl(id))==BST_CHECKED;}
void setCheck(int id,bool val){Button_SetCheck(ctl(id),val?BST_CHECKED:BST_UNCHECKED);}
void remember(const wchar_t* key,int v){
    WritePrivateProfileStringW(L"Options",key,std::to_wstring(v).c_str(),ini.c_str());
}
int option(const wchar_t* key,int def){return GetPrivateProfileIntW(L"Options",key,def,ini.c_str());}
fs::path known(REFKNOWNFOLDERID id){
    PWSTR raw=nullptr;
    check_hresult(SHGetKnownFolderPath(id,KF_FLAG_CREATE,nullptr,&raw));
    fs::path dir=raw; CoTaskMemFree(raw); return dir;
}
bool startup(bool enable){
    try{
        if(!enable){fs::remove(shortcut);return true;}
        wchar_t exe[MAX_PATH]{};
        if(GetModuleFileNameW(nullptr,exe,MAX_PATH)>=MAX_PATH)return false;
        auto link=create_instance<IShellLinkW>(CLSID_ShellLink,CLSCTX_INPROC_SERVER);
        check_hresult(link->SetPath(exe));
        check_hresult(link->SetDescription(L"Mad Movie Recorder · 롤 게임 창 녹화"));
        check_hresult(link.as<IPersistFile>()->Save(shortcut.c_str(),TRUE));
        return true;
    }catch(...){return false;}
}
void openEditor(){ShellExecuteW(app,L"open",editor,nullptr,nullptr,SW_SHOWNORMAL);}
void openFolder(const fs::path& file={}){
    if(file.empty())ShellExecuteW(app,L"open",folder.c_str(),nullptr,nullptr,SW_SHOWNORMAL);
    else {
        auto item=ILCreateFromPathW(file.c_str());
        if(item){SHOpenFolderAndSelectItems(item,0,nullptr,0);ILFree(item);}
    }
}
void listFiles(){
    recent.clear();
    std::error_code ec;
    for(auto const& it:fs::directory_iterator(folder,ec)){
        auto name=it.path().filename().wstring();
        if(name.starts_with(L"LoL-") && it.path().extension()==L".mp4" && it.is_regular_file(ec))
            recent.push_back(it.path());
    }
    std::sort(recent.rbegin(),recent.rend());
    ComboBox_ResetContent(ctl(RECENT));
    for(auto& p:recent)ComboBox_AddString(ctl(RECENT),p.filename().c_str());
    if(recent.empty())ComboBox_AddString(ctl(RECENT),L"아직 녹화한 게임이 없어요");
    ComboBox_SetCurSel(ctl(RECENT),0);
    EnableWindow(ctl(PLAY),!recent.empty());
}
struct Target {DWORD pid=0; HWND win=nullptr; LONG area=0;};
bool isGame(DWORD pid){
    handle proc{OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION,FALSE,pid)};
    if(!proc)return false;
    wchar_t path[2048]; DWORD count=ARRAYSIZE(path);
    if(!QueryFullProcessImageNameW(proc.get(),0,path,&count))return false;
    auto name=wcsrchr(path,L'\\');
    return name && !_wcsicmp(name+1,L"League of Legends.exe");
}
BOOL CALLBACK findGame(HWND h,LPARAM lp){
    auto& target=*reinterpret_cast<Target*>(lp);
    if(!IsWindowVisible(h)||IsIconic(h)||GetWindow(h,GW_OWNER))return TRUE;
    RECT rc{};
    GetClientRect(h,&rc);
    LONG area=rc.right*rc.bottom;
    if(rc.right<640 || rc.bottom<360 || area<=target.area)return TRUE;
    DWORD pid{};
    GetWindowThreadProcessId(h,&pid);
    if(pid && isGame(pid)) target={pid,h,area};
    return TRUE;
}
void tray(DWORD action){
    if(testingUI)return;
    NOTIFYICONDATAW t{sizeof(t)};
    t.hWnd=app;t.uID=1;t.uFlags=NIF_ICON|NIF_TIP|NIF_MESSAGE;
    t.uCallbackMessage=trayMsg;t.hIcon=logo;
    wcsncpy_s(t.szTip,(wstring(title)+L"  ·  "+status).c_str(),_TRUNCATE);
    Shell_NotifyIconW(action,&t);
}
void show(){
    ShowWindow(app,SW_RESTORE);SetForegroundWindow(app);
}
void state(wstring s,wstring d){
    if(s==status && d==details)return;
    status=s;details=d;
    SetWindowTextW(ctl(REC),job?L"녹화 중지":armed?L"자동 녹화 끄기":L"자동 녹화 켜기");
    EnableWindow(ctl(AUDIO),!job);EnableWindow(ctl(PROFILE),!job);
    EnableWindow(ctl(DEMO),!job);
    EnableWindow(ctl(REC),!job||!job->stop);
    tray(NIM_MODIFY);
    RECT r{0,px(77),px(530),px(207)};
    InvalidateRect(app,&r,FALSE);
    InvalidateRect(ctl(REC),nullptr,FALSE);
}
void idle(){
    state(armed?L"게임 시작 대기 중":L"자동 녹화 꺼짐",
        armed?L"롤 게임 창이 열리면 자동으로 시작해요.":L"켜면 롤 게임 창만 자동으로 녹화해요.");
}
void finish(){
    finishing=true;worker.join();
    auto j=std::move(job);
    ignored=(j->resized||j->diagnostic)?0:j->pid;
    idle();
    std::error_code ec;
    bool saved=j->frames>0 && fs::exists(j->path,ec) && fs::file_size(j->path,ec)>1000 && !ec;
    if(!saved || FAILED(j->error)){
        if(!j->frames)fs::remove(j->path,ec);
        if(!j->stop && !j->resized){
            wchar_t msg[512];
            swprintf_s(msg,L"%s\n%s (0x%08X)\n녹화 폴더와 디스크 공간을 확인하고, 롤을 테두리 없는 창 모드로 실행해 주세요.",
                j->spaceLow?L"저장 공간이 부족합니다.":L"녹화를 완료하지 못했습니다.",j->step,(UINT)j->error);
            if(j->error==E_ACCESSDENIED)
                swprintf_s(msg,L"%s 단계에서 Windows가 접근을 거부했어요 (0x80070005).\n화면 캡처 권한과 기기 정책을 확인하세요. 이 PC에서는 녹화가 제한될 수 있어요.",j->step);
            MessageBoxW(app,msg,title,MB_OK|MB_ICONWARNING);
        }
    } else if(j->diagnostic){
        if(MessageBoxW(app,L"테스트 영상을 동영상 폴더에 저장했어요.\n녹화 앱 창이 잘 보이는지 재생할까요?\n이 테스트에는 소리가 없습니다.",title,MB_YESNO)==IDYES)
            ShellExecuteW(app,L"open",j->path.c_str(),nullptr,nullptr,SW_SHOWNORMAL);
    } else if(!j->resized){
        show();
        wstring msg=j->spaceLow?L"디스크 여유 공간이 부족해 녹화를 중지했어요.\n":L"";
        msg+=j->path.filename().wstring()+L"\n이 영상으로 매드무비를 만들까요?\n\n"
            L"예   ·   편집기와 녹화 폴더 열기\n아니요   ·   이번 녹화본 삭제\n취소   ·   PC에 그대로 보관";
        int answer=MessageBoxW(app,msg.c_str(),title,MB_YESNOCANCEL|MB_DEFBUTTON3|MB_ICONQUESTION);
        if(answer==IDYES){openEditor();openFolder(j->path);}
        if(answer==IDNO && !fs::remove(j->path,ec) && ec)
            MessageBoxW(app,L"파일이 사용 중이어서 삭제하지 못했어요.",title,MB_OK);
    }
    listFiles();finishing=false;
    if(exiting)DestroyWindow(app);
}
void tick(){
    if(finishing)return;
    if(job){
        if(job->done){finish();return;}
        if(job->stop){state(L"파일 저장 중",L"MP4 녹화를 마무리하고 있어요.");return;}
        if(job->started){
            unsigned t=job->seconds.load();
            auto p=job->profile;
            wchar_t label[100],line[160];
            swprintf_s(label,L"녹화 중   %02u:%02u:%02u",t/3600,(t/60)%60,t%60);
            swprintf_s(line,L"%u × %u   ·   %u FPS   ·   %s",p.w,p.h,p.fps,
                job->hasAudio?L"게임 소리":L"화면만 녹화");
            state(label,line);
        }
        return;
    }
    if(!armed)return;
    Target target;
    EnumWindows(findGame,(LPARAM)&target);
    if(!target.pid){if(ignored && !isGame(ignored))ignored=0;return;}
    if(ignored==target.pid)return;
    SYSTEMTIME t;GetLocalTime(&t);
    wchar_t name[96];
    swprintf_s(name,L"LoL-%04u%02u%02u-%02u%02u%02u-%03u.mp4",t.wYear,t.wMonth,t.wDay,
        t.wHour,t.wMinute,t.wSecond,t.wMilliseconds);
    fs::path path=folder/name;
    if(fs::exists(path))return;
    job=std::make_unique<Job>();job->window=target.win;job->pid=target.pid;
    job->path=path;job->wantAudio=checked(AUDIO);job->quality=ComboBox_GetCurSel(ctl(PROFILE));
    state(L"게임 창 연결 중",L"녹화를 준비하고 있어요.");
    worker=std::thread(&Job::run,job.get());
}


HFONT face(int size,int weight){
    return CreateFontW(-px(size),0,0,0,weight,FALSE,FALSE,FALSE,DEFAULT_CHARSET,
        0,0,CLEARTYPE_QUALITY,0,L"Malgun Gothic");
}
void label(HDC dc,const wchar_t* text,HFONT f,COLORREF color,int x,int y){
    SetBkMode(dc,TRANSPARENT);SetTextColor(dc,color);
    auto prev=SelectObject(dc,f);TextOutW(dc,px(x),px(y),text,(int)wcslen(text));SelectObject(dc,prev);
}
void paint(){
    PAINTSTRUCT ps;auto dc=BeginPaint(app,&ps);
    FillRect(dc,&ps.rcPaint,background);
    DrawIconEx(dc,px(26),px(23),logo,px(36),px(36),0,nullptr,DI_NORMAL);
    label(dc,L"MAD MOVIE   /   RECORDER",bold,ink,74,28);
    label(dc,L"v0.1   BETA",small,lime,421,32);
    RECT r{px(24),px(78),px(506),px(199)};FillRect(dc,&r,card);
    label(dc,job?L"●  REC":armed?L"●  READY":L"●  OFF",small,job?red:armed?lime:dim,42,92);
    label(dc,status.c_str(),big,ink,42,115);
    label(dc,details.c_str(),small,dim,42,157);
    label(dc,L"녹화 품질",bold,ink,26,230);
    label(dc,L"자동 설정은 게임 시작 시 CPU 코어 수와 여유 메모리로 결정해요.",small,dim,26,274);
    label(dc,L"최근 녹화",bold,ink,26,385);
    label(dc,L"편집하려면 녹화한 MP4를 웹 편집기에 끌어다 놓으세요.",small,dim,26,472);
    label(dc,L"최소화하면 트레이에서 실행됩니다. 닫으면 녹화도 종료됩니다.",small,dim,26,572);
    EndPaint(app,&ps);
}
void controls(){
    font=face(15,500);bold=face(17,700);big=face(24,700);small=face(13,500);
    auto control=[](int id,const wchar_t* name,int x,int y,int w,int h,DWORD style=BS_OWNERDRAW,bool combo=false){
        HWND c=CreateWindowW(combo?L"COMBOBOX":L"BUTTON",name,WS_TABSTOP|WS_CHILD|WS_VISIBLE|style,
            px(x),px(y),px(w),px(h),app,(HMENU)(INT_PTR)id,GetModuleHandle(nullptr),nullptr);
        SendMessageW(c,WM_SETFONT,(WPARAM)font,TRUE);
    };
    control(REC,L"",334,114,152,48);
    control(PROFILE,L"",203,226,302,180,CBS_DROPDOWNLIST|WS_VSCROLL,true);
    for(auto name:{L"자동   ·   권장",L"저부하   ·   최대 540p / 24 FPS",L"표준   ·   최대 720p / 30 FPS"})
        ComboBox_AddString(ctl(PROFILE),name);
    ComboBox_SetCurSel(ctl(PROFILE),std::clamp(option(L"Quality",0),0,2));
    control(AUDIO,L"  게임 소리만 녹음 (Windows 11)",27,308,315,26,BS_AUTOCHECKBOX);
    control(DEMO,L"3초 녹화 테스트",348,313,157,43);
    control(BOOT,L"  Windows 시작 시 앱 실행",27,343,420,26,BS_AUTOCHECKBOX);
    setCheck(AUDIO,option(L"Sound",1)!=0);setCheck(BOOT,fs::exists(shortcut));
    control(RECENT,L"",26,425,348,270,CBS_DROPDOWNLIST|WS_VSCROLL,true);
    control(PLAY,L"영상 보기",387,420,118,38);
    control(OPEN,L"녹화 폴더 열기",26,508,221,46);
    control(WEB,L"웹 편집기 열기   ↗",260,508,245,46);
    armed=option(L"Armed",0)!=0;
    listFiles();idle();tray(NIM_ADD);
    if(!testingUI)SetTimer(app,1,1000,nullptr);
}
void drawButton(DRAWITEMSTRUCT& d){
    auto dc=d.hDC;
    bool primary=d.CtlID==REC||d.CtlID==WEB;
    bool down=d.itemState&ODS_SELECTED;
    COLORREF fill=primary?((d.CtlID==REC&&job)?red:lime):RGB(38,41,49);
    if(down)fill=primary?RGB(166,214,60):panel;
    HBRUSH brush=CreateSolidBrush(fill);FillRect(dc,&d.rcItem,brush);DeleteObject(brush);
    auto old=SelectObject(dc,font);
    SetBkMode(dc,TRANSPARENT);SetTextColor(dc,primary?bg:(d.itemState&ODS_DISABLED?dim:ink));
    wchar_t text[100];GetWindowTextW(d.hwndItem,text,100);
    DrawTextW(dc,text,-1,&d.rcItem,DT_SINGLELINE|DT_CENTER|DT_VCENTER);
    if(d.itemState&ODS_FOCUS)DrawFocusRect(dc,&d.rcItem);
    SelectObject(dc,old);
}
LRESULT CALLBACK windowProc(HWND h, UINT msg,WPARAM wp,LPARAM lp) try{
    switch(msg){
    case WM_CREATE:app=h;dpi=GetDpiForWindow(h);controls();return 0;
    case WM_PAINT:paint();return 0;
    case WM_DRAWITEM:drawButton(*(DRAWITEMSTRUCT*)lp);return TRUE;
    case WM_CTLCOLORSTATIC:case WM_CTLCOLORBTN:case WM_CTLCOLORLISTBOX:
        SetBkColor((HDC)wp,bg);SetTextColor((HDC)wp,ink);return (LRESULT)background;
    case WM_TIMER:tick();return 0;
    case WM_SIZE:if(wp==SIZE_MINIMIZED && !exiting)ShowWindow(h,SW_HIDE);return 0;
    case trayMsg:if(lp==WM_LBUTTONUP || lp==WM_RBUTTONUP)show();return 0;
    case WM_COMMAND:
        switch(LOWORD(wp)){
        case DEMO:
            if(job||finishing)break;
            if(MessageBoxW(h,L"지금 보이는 녹화 앱 창만 3초간 녹화하고 동영상 폴더에 테스트 MP4를 저장합니다. 시작할까요?",title,MB_YESNO)!=IDYES)break;
            if(job||finishing)break;
            job=std::make_unique<Job>();job->diagnostic=true;
            job->window=app;job->pid=GetCurrentProcessId();
            job->path=folder/(L"Recorder-test-"+std::to_wstring(GetTickCount64())+L".mp4");
            job->quality=ComboBox_GetCurSel(ctl(PROFILE));
            state(L"녹화 테스트 준비 중",L"이 앱의 창만 3초간 녹화해요.");
            worker=std::thread(&Job::run,job.get());
            break;
        case REC:
            if(job){job->stop=true;tick();}
            else{
                if(!armed && MessageBoxW(h,L"이후 앱 실행 중에는 롤 게임 창이 열리면 녹화를 시작해요.\n"
                    L"소리 설정은 게임에만 적용돼요. 파일은 이 PC에 저장됩니다.\n"
                    L"언제든지 자동 녹화를 끌 수 있어요.\n\n자동 녹화를 켤까요?",title,
                    MB_YESNO|MB_DEFBUTTON2|MB_ICONQUESTION)!=IDYES)break;
                armed=!armed;ignored=0;remember(L"Armed",armed);idle();
            }break;
        case AUDIO:remember(L"Sound",checked(AUDIO));break;
        case BOOT:
            if(!startup(checked(BOOT))){
                setCheck(BOOT,fs::exists(shortcut));
                MessageBoxW(h,L"시작 프로그램 설정을 변경하지 못했어요.",title,MB_OK|MB_ICONWARNING);
            }break;
        case PROFILE:if(HIWORD(wp)==CBN_SELCHANGE)remember(L"Quality",ComboBox_GetCurSel(ctl(PROFILE)));break;
        case PLAY:{
            auto i=(size_t)ComboBox_GetCurSel(ctl(RECENT));
            if(i<recent.size())ShellExecuteW(h,L"open",recent[i].c_str(),nullptr,nullptr,SW_SHOWNORMAL);
            break;}
        case WEB:openEditor();break;
        case OPEN:openFolder();break;
        }return 0;
    case WM_CLOSE:
        if(job){exiting=true;job->stop=true;tick();return 0;}
        DestroyWindow(h);return 0;
    case WM_DESTROY:tray(NIM_DELETE);KillTimer(h,1);PostQuitMessage(0);return 0;
    }
    return DefWindowProcW(h,msg,wp,lp);
}catch(...){
    if(msg==WM_CREATE)return -1;
    if(!job){armed=false;state(L"폴더 접근 오류",L"저장 폴더를 확인해 주세요.");}
    return 0;
}

// Test encoder, GPU conversion and container without capturing the desktop.
int selfTest(bool gpu){
    fs::path path=gpu?L"test-gpu.mp4":L"test-encode.mp4";
    Profile p{640,360,30,1500000};
    Writer w; w.open(path,p,true);
    Scaler scale;
    if(gpu)scale.init(1280,720,p);
    std::vector<BYTE> frame(p.w*p.h*3/2,128);
    std::vector<UINT> pixels(1280*720);
    for(unsigned i=0;i<60;i++){
        auto start=i*second/30;
        if(gpu){
            std::fill(pixels.begin(),pixels.end(),0xff112244+i*0x030201);
            scale.ctx->UpdateSubresource(scale.source.get(),0,nullptr,pixels.data(),1280*4,0);
            scale.send(w,p,start,second/30);
        }else{
            std::fill_n(frame.begin(),p.w*p.h,BYTE(i*3+28));
            w.write(w.video,start,second/30,frame.data(),UINT(frame.size()));
        }
        w.write(w.sound,start,second/30,nullptr,1600*4);
    }
    w.close();
    return fs::file_size(path)>1000?0:1;
}
int WINAPI wWinMain(HINSTANCE instance,HINSTANCE,LPWSTR args,int){
    bool testing=wstring(args).starts_with(L"--test");
    try{
        init_apartment(apartment_type::single_threaded);
        check_hresult(MFStartup(MF_VERSION));
        testingUI=wstring(args)==L"--test-ui";
        if(testing && !testingUI){int result=selfTest(wstring(args)==L"--test-gpu");MFShutdown();return result;}
        handle lock{CreateMutexW(nullptr,FALSE,L"Local\\MadMovieRecorder01")};
        if(GetLastError()==ERROR_ALREADY_EXISTS){
            auto h=FindWindowW(L"MadRecorder01",nullptr);if(h){ShowWindow(h,SW_RESTORE);SetForegroundWindow(h);}
            return 0;
        }
        SetProcessDpiAwarenessContext(DPI_AWARENESS_CONTEXT_SYSTEM_AWARE);
        dpi=GetDpiForSystem();
        if(testingUI){
            folder=fs::current_path();ini=folder/L"test.ini";shortcut=folder/L"test.lnk";
        }else{
            folder=known(FOLDERID_Videos)/L"Mad Movie Recorder";fs::create_directories(folder);
            auto config=known(FOLDERID_LocalAppData)/L"Mad Movie Recorder";fs::create_directories(config);
            ini=config/L"options.ini";
            shortcut=known(FOLDERID_Startup)/L"Mad Movie Recorder.lnk";
        }
        logo=LoadIconW(instance,MAKEINTRESOURCE(101));
        WNDCLASSW wc{};wc.hInstance=instance;wc.lpszClassName=L"MadRecorder01";wc.lpfnWndProc=windowProc;
        wc.hCursor=LoadCursor(nullptr,IDC_ARROW);wc.hIcon=logo;wc.hbrBackground=background;
        check_bool(RegisterClassW(&wc));
        DWORD style=WS_OVERLAPPED|WS_CAPTION|WS_SYSMENU|WS_MINIMIZEBOX|WS_CLIPCHILDREN;
        RECT r{0,0,px(530),px(612)};AdjustWindowRectExForDpi(&r,style,FALSE,0,dpi);
        HWND h=CreateWindowW(wc.lpszClassName,title,style,CW_USEDEFAULT,CW_USEDEFAULT,
            r.right-r.left,r.bottom-r.top,nullptr,nullptr,instance,nullptr);
        check_bool(h!=nullptr);
        if(testingUI){
            bool ok=ctl(REC) && ctl(DEMO) && ctl(BOOT) && ctl(AUDIO) && ctl(WEB) && ctl(OPEN)
                && ComboBox_GetCount(ctl(PROFILE))==3 && !armed && checked(AUDIO);
            DestroyWindow(h);MFShutdown();return ok?0:1;
        }
        BOOL dark=TRUE;DwmSetWindowAttribute(h,DWMWA_USE_IMMERSIVE_DARK_MODE,&dark,sizeof(dark));
        ShowWindow(h,SW_SHOWNORMAL);
        MSG m;
        while(GetMessageW(&m,nullptr,0,0)>0)if(!IsDialogMessage(h,&m)){TranslateMessage(&m);DispatchMessageW(&m);}
        if(worker.joinable()){job->stop=true;worker.join();}
        MFShutdown();uninit_apartment();return 0;
    }catch(...){
        auto err=to_hresult();
        if(!testing)MessageBoxW(nullptr,L"Windows 미디어 기능과 동영상 폴더 접근 권한을 확인해 주세요.",title,MB_ICONERROR);
        return int(err);
    }
}

